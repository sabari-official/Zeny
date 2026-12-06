import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import AppError, NotFoundError
from backend.app.models.account import AppUser, GmailAccount, LocalProfile
from backend.app.models.audit import AuditEvent
from backend.app.models.email import Email, EmailThread
from backend.app.services.backup.manager import (
    DataRetentionService,
    RestorePreflightService,
    SQLiteExportService,
)


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {
        "X-Session-Token": settings.local_api_session_secret,
    }


@pytest.mark.asyncio
async def test_backup_export_rejects_path_traversal(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_data_dir", tmp_path / "app-data")
    response = await client.post(
        "/api/v1/backups/sqlite-export",
        headers=auth_headers,
        json={"destination_filename": "../../outside.sqlite"},
    )
    assert response.status_code == 400
    assert not (tmp_path / "outside.sqlite").exists()


@pytest.mark.asyncio
async def test_restore_preview_rejects_paths_outside_backup_directory(
    client: AsyncClient,
    auth_headers: dict[str, str],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_data_dir", tmp_path / "app-data")
    external_file = tmp_path / "untrusted.sqlite"
    external_file.write_bytes(b"not a backup")

    response = await client.post(
        "/api/v1/backups/restore/preview",
        headers=auth_headers,
        json={"backup_file_path": str(external_file)},
    )
    assert response.status_code == 400
    assert "app backup directory" in response.json()["error"]["message"]


@pytest.mark.asyncio
async def test_sqlite_export_and_preflight_inspection(db_session: AsyncSession, tmp_path: Path) -> None:
    """FR-DATA-002, FR-DATA-003, FR-DATA-004: SQLite export and preflight inspection."""
    user = AppUser(email="backup_user@example.com", full_name="Backup User")
    db_session.add(user)
    await db_session.flush()

    acct = GmailAccount(
        user_id=user.id,
        email_address="backup_user@example.com",
        status="active",
    )
    db_session.add(acct)
    await db_session.flush()

    thread = EmailThread(
        gmail_account_id=acct.id,
        gmail_thread_id="th_bk_01",
        subject_normalized="Export test thread",
    )
    db_session.add(thread)
    await db_session.flush()

    email = Email(
        gmail_account_id=acct.id,
        thread_id=thread.id,
        gmail_message_id="msg_bk_01",
        from_address="sender@example.com",
        subject="Export Subject",
        snippet="Snippet text",
        body_text="Full body content for backup test",
        internal_date=datetime.now(UTC),
        content_hash="hash_backup_001",
    )
    db_session.add(email)
    await db_session.commit()

    export_file = tmp_path / "test_export.sqlite"
    meta = await SQLiteExportService.export_database(
        session=db_session,
        output_path=export_file,
        account_id=acct.id,
    )

    assert meta.file_size_bytes > 0
    assert meta.total_records >= 3
    assert export_file.exists()

    # Preflight check
    report = RestorePreflightService.inspect_sqlite_backup(export_file)
    assert report["verified"] is True
    assert report["record_counts"]["emails"] == 1
    assert report["record_counts"]["accounts"] == 1

    export_file.with_suffix(".json").unlink()
    manifest_free_report = RestorePreflightService.inspect_sqlite_backup(export_file)
    assert manifest_free_report["structurally_valid"] is True
    assert manifest_free_report["checksum_verified"] is False
    assert manifest_free_report["verified"] is False


@pytest.mark.asyncio
async def test_restore_preflight_detects_tampered_checksum(
    tmp_path: Path,
) -> None:
    """FR-DATA-003: Checksum mismatch raises clear error."""
    fake_file = tmp_path / "corrupt.sqlite"
    fake_file.write_bytes(b"corrupted binary data")

    manifest = fake_file.with_suffix(".json")
    manifest.write_text(
        json.dumps({"sha256_checksum": "0" * 64}),
        encoding="utf-8",
    )

    with pytest.raises(AppError) as exc:
        RestorePreflightService.inspect_sqlite_backup(fake_file)
    assert exc.value.code == "CHECKSUM_MISMATCH"


@pytest.mark.asyncio
async def test_sqlite_export_never_overwrites_existing_file(db_session: AsyncSession, tmp_path: Path) -> None:
    existing = tmp_path / "important.sqlite"
    existing.write_bytes(b"preserve this file")

    with pytest.raises(AppError) as exc:
        await SQLiteExportService.export_database(db_session, existing)

    assert exc.value.code == "BACKUP_ALREADY_EXISTS"
    assert existing.read_bytes() == b"preserve this file"


@pytest.mark.asyncio
async def test_data_retention_prunes_records_safely(
    db_session: AsyncSession,
) -> None:
    """FR-DATA-005: Retention service prunes only records older than threshold."""
    old_time = datetime.now(UTC) - timedelta(days=40)
    recent_time = datetime.now(UTC) - timedelta(days=2)

    old_event = AuditEvent(
        actor="system",
        action="OLD_EVENT",
        target_type="system",
        target_id="1",
        result="success",
        request_id="req1",
        created_at=old_time,
    )
    recent_event = AuditEvent(
        actor="system",
        action="RECENT_EVENT",
        target_type="system",
        target_id="2",
        result="success",
        request_id="req2",
        created_at=recent_time,
    )
    db_session.add_all([old_event, recent_event])
    await db_session.commit()

    cutoff = datetime.now(UTC) - timedelta(days=30)
    pruned_count = await DataRetentionService.prune_audit_logs(db_session, cutoff)
    assert pruned_count == 1


@pytest.mark.asyncio
async def test_delete_local_data_rejects_account_from_another_profile(
    db_session: AsyncSession,
) -> None:
    user = AppUser(email="foreign-backup-profile@example.com")
    other_profile = LocalProfile(display_name="Foreign backup profile")
    db_session.add_all([user, other_profile])
    await db_session.flush()
    foreign_account = GmailAccount(
        user_id=user.id,
        profile_id=other_profile.id,
        email_address="foreign-backup@example.com",
    )
    db_session.add(foreign_account)
    await db_session.commit()

    with pytest.raises(NotFoundError):
        await DataRetentionService.delete_account_local_data(db_session, foreign_account.id)
