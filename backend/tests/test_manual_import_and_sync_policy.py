from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.errors import AppError
from backend.app.db.repositories.job_repository import JobRepository
from backend.app.models.account import AppUser, GmailAccount, OAuthCredential
from backend.app.models.jobs import ProcessingJob
from backend.app.services.sync.ingestion import execute_manual_import_job


@pytest.mark.asyncio
async def test_direct_account_registration_is_rejected(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    response = await client.post(
        "/api/v1/accounts/connect_direct",
        headers=auth_headers,
        json={"email_address": "someone@example.com"},
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.asyncio
async def test_update_credentials_path_validation(
    client: AsyncClient,
    auth_headers: dict[str, str],
    tmp_path,
) -> None:
    """Verifies that update_credentials_path strictly validates file type, structure, and required keys."""
    import json

    from backend.app.core.config import settings

    orig_path = settings.google_oauth_client_config_path
    try:
        # 1. Non-existent file -> 404
        missing_path = tmp_path / "missing.json"
        res = await client.post(
            "/api/v1/accounts/update_credentials_path",
            headers=auth_headers,
            json={"config_path": str(missing_path)},
        )
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "NOT_FOUND"

        # 2. Non-JSON file (.txt) -> 400
        txt_file = tmp_path / "creds.txt"
        txt_file.write_text("not json", encoding="utf-8")
        res = await client.post(
            "/api/v1/accounts/update_credentials_path",
            headers=auth_headers,
            json={"config_path": str(txt_file)},
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "POLICY_VIOLATION"
        assert "JSON file" in res.json()["error"]["message"]

        # 3. Malformed JSON -> 400
        bad_json = tmp_path / "bad.json"
        bad_json.write_text("{broken json", encoding="utf-8")
        res = await client.post(
            "/api/v1/accounts/update_credentials_path",
            headers=auth_headers,
            json={"config_path": str(bad_json)},
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "POLICY_VIOLATION"
        assert "invalid JSON" in res.json()["error"]["message"]

        # 4. Missing installed/web keys -> 400
        incomplete_json = tmp_path / "incomplete.json"
        incomplete_json.write_text(json.dumps({"some_key": "some_value"}), encoding="utf-8")
        res = await client.post(
            "/api/v1/accounts/update_credentials_path",
            headers=auth_headers,
            json={"config_path": str(incomplete_json)},
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "POLICY_VIOLATION"
        assert "installed" in res.json()["error"]["message"]

        # 5. Missing client_secret in installed block -> 400
        no_secret_json = tmp_path / "no_secret.json"
        no_secret_json.write_text(
            json.dumps({"installed": {"client_id": "cid123"}}),
            encoding="utf-8",
        )
        res = await client.post(
            "/api/v1/accounts/update_credentials_path",
            headers=auth_headers,
            json={"config_path": str(no_secret_json)},
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "POLICY_VIOLATION"
        assert "client_secret" in res.json()["error"]["message"]

        # 6. Valid Google OAuth Client Secret JSON -> 200
        valid_json = tmp_path / "client_secret.json"
        valid_json.write_text(
            json.dumps(
                {
                    "installed": {
                        "client_id": "test-client-id.apps.googleusercontent.com",
                        "client_secret": "test-secret-value",
                        "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                        "token_uri": "https://oauth2.googleapis.com/token",
                    }
                }
            ),
            encoding="utf-8",
        )
        res = await client.post(
            "/api/v1/accounts/update_credentials_path",
            headers=auth_headers,
            json={"config_path": str(valid_json)},
        )
        assert res.status_code == 200
        assert res.json()["status"] == "ok"
        assert res.json()["exists"] is True
    finally:
        settings.google_oauth_client_config_path = orig_path


@pytest.mark.asyncio
async def test_oauth_authorize_fails_closed_without_google_credentials(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """The supported desktop OAuth path fails closed without client credentials."""
    response = await client.post("/api/v1/accounts/authorize_oauth", headers=auth_headers)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "POLICY_VIOLATION"
    assert "OAuth client secret file not found" in response.json()["error"]["message"]


@pytest.mark.asyncio
async def test_import_job_creation_requires_confirmation(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
) -> None:
    """Import without confirmation=True must fail policy check."""
    user = AppUser(email="owner@test.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    account = GmailAccount(user_id=user.id, email_address="owner@gmail.com")
    db_session.add(account)
    await db_session.commit()
    await db_session.refresh(account)

    # 1. Unconfirmed attempt
    res_unconfirmed = await client.post(
        f"/api/v1/accounts/{account.id}/import",
        headers=auth_headers,
        json={"idempotency_key": "k1", "confirmed": False},
    )
    assert res_unconfirmed.status_code == 400
    assert res_unconfirmed.json()["error"]["code"] == "POLICY_VIOLATION"

    # 2. Confirmed user action creates job
    res_confirmed = await client.post(
        f"/api/v1/accounts/{account.id}/import",
        headers=auth_headers,
        json={"idempotency_key": "k1", "confirmed": True},
    )
    assert res_confirmed.status_code == 200
    data = res_confirmed.json()
    assert data["status"] == "queued"
    assert data["idempotency_key"] == "k1"


@pytest.mark.asyncio
async def test_manual_sync_without_oauth_creates_no_orphan_job(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
) -> None:
    """Sync Now endpoint creates a durable manual sync job."""
    user = AppUser(email="sync_user@test.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    account = GmailAccount(user_id=user.id, email_address="sync_user@gmail.com")
    db_session.add(account)
    await db_session.commit()
    await db_session.refresh(account)

    response = await client.post(
        f"/api/v1/accounts/{account.id}/sync?idempotency_key=sync-key-manual-1",
        headers=auth_headers,
    )
    assert response.status_code == 400
    assert "Authorize this Gmail account" in response.json()["error"]["message"]
    jobs = await db_session.scalars(select(ProcessingJob).where(ProcessingJob.gmail_account_id == account.id))
    assert list(jobs) == []


@pytest.mark.asyncio
async def test_manual_sync_persists_completion_state(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend.app.services.gmail import sync_service

    user = AppUser(email="sync_success_user@test.com")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(user_id=user.id, email_address="sync_success@gmail.com")
    db_session.add(account)
    await db_session.flush()
    db_session.add(
        OAuthCredential(
            gmail_account_id=account.id,
            encrypted_refresh_token="test-encrypted-token",
        )
    )
    await db_session.commit()

    sync_calls = 0

    async def fake_sync(**_: object) -> int:
        nonlocal sync_calls
        sync_calls += 1
        return 2

    monkeypatch.setattr(sync_service, "fetch_and_ingest_messages", fake_sync)
    response = await client.post(
        f"/api/v1/accounts/{account.id}/sync?idempotency_key=sync-success-1",
        headers=auth_headers,
    )
    assert response.status_code == 200
    assert response.json()["status"] == "completed"
    job = await db_session.scalar(select(ProcessingJob).where(ProcessingJob.id == response.json()["job_id"]))
    assert job is not None
    assert job.status == "completed"
    assert job.finished_at is not None

    retry = await client.post(
        f"/api/v1/accounts/{account.id}/sync?idempotency_key=sync-success-1",
        headers=auth_headers,
    )
    assert retry.status_code == 200
    assert retry.json()["job_id"] == response.json()["job_id"]
    assert retry.json()["status"] == "completed"
    assert sync_calls == 1


@pytest.mark.asyncio
async def test_notification_sync_fetches_recent_mail_without_historical_backfill(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend.app.core.config import settings
    from backend.app.services.gmail import sync_service

    user = AppUser(email="notification_sync_user@test.com")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(
        user_id=user.id,
        profile_id=settings.local_profile_id,
        email_address="notification_sync@gmail.com",
        status="active",
    )
    account_without_credentials = GmailAccount(
        user_id=user.id,
        profile_id=settings.local_profile_id,
        email_address="not_authorized@gmail.com",
        status="active",
    )
    db_session.add_all([account, account_without_credentials])
    await db_session.flush()
    db_session.add(OAuthCredential(gmail_account_id=account.id, encrypted_refresh_token="encrypted"))
    await db_session.commit()

    sync_arguments: list[dict[str, object]] = []

    async def fake_sync(**kwargs: object) -> int:
        sync_arguments.append(kwargs)
        return 2

    monkeypatch.setattr(sync_service, "fetch_and_ingest_messages", fake_sync)
    response = await client.post("/api/v1/accounts/notifications_sync", headers=auth_headers)

    assert response.status_code == 200
    results = {item["account_id"]: item for item in response.json()["results"]}
    assert results[str(account.id)] == {"account_id": str(account.id), "status": "synced", "count": 2}
    assert results[str(account_without_credentials.id)]["status"] == "needs_oauth"
    assert len(sync_arguments) == 1
    assert sync_arguments[0]["max_results"] == 50


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("sync_error", "expected_code", "expected_message"),
    [
        (
            RuntimeError("provider response leaked-token-value"),
            "SYNC_FAILED",
            "Manual sync failed. Check the connection and retry.",
        ),
        (
            AppError(
                "GMAIL_AUTH_REFRESH_FAILED",
                "Gmail authorization expired. Reconnect this account and try again.",
                status_code=401,
            ),
            "GMAIL_AUTH_REFRESH_FAILED",
            "Gmail authorization expired. Reconnect this account and try again.",
        ),
    ],
)
async def test_manual_sync_failure_records_safe_error_only(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
    sync_error: Exception,
    expected_code: str,
    expected_message: str,
) -> None:
    from backend.app.services.gmail import sync_service

    user = AppUser(email="sync_failure_user@test.com")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(user_id=user.id, email_address="sync_failure@gmail.com")
    db_session.add(account)
    await db_session.flush()
    db_session.add(
        OAuthCredential(
            gmail_account_id=account.id,
            encrypted_refresh_token="test-encrypted-token",
        )
    )
    await db_session.commit()

    async def fake_sync(**_: object) -> int:
        raise sync_error

    monkeypatch.setattr(sync_service, "fetch_and_ingest_messages", fake_sync)
    response = await client.post(
        f"/api/v1/accounts/{account.id}/sync?idempotency_key=sync-failure-1",
        headers=auth_headers,
    )
    assert response.status_code == 200
    assert response.json()["status"] == "failed"
    assert "leaked-token-value" not in response.text
    job = await db_session.scalar(select(ProcessingJob).where(ProcessingJob.id == response.json()["job_id"]))
    assert job is not None
    assert job.status == "failed"
    assert job.safe_error_code == expected_code
    assert job.safe_error_message == expected_message
    assert response.json()["safe_error_code"] == expected_code
    assert response.json()["safe_error_message"] == expected_message
    assert "leaked-token-value" not in (job.safe_error_message or "")


@pytest.mark.asyncio
async def test_cooperative_cancellation_during_import(
    db_session: AsyncSession,
) -> None:
    """Import job execution stops safely when cancel_requested_at is set."""
    user = AppUser(email="cancel_user@test.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    account = GmailAccount(user_id=user.id, email_address="cancel_user@gmail.com")
    db_session.add(account)
    await db_session.commit()
    await db_session.refresh(account)

    repo = JobRepository(db_session)
    job, _ = await repo.get_or_create_job(
        user_id=user.id,
        gmail_account_id=account.id,
        job_type="gmail_import",
        idempotency_key="cancel-test-key",
        trigger_source="user_action",
    )

    # Set cancel request
    job.cancel_requested_at = datetime.now(UTC)
    await db_session.commit()

    sample_batch = [
        {
            "gmail_message_id": f"msg_cancel_{i}",
            "gmail_thread_id": "thread_cancel_1",
            "subject": f"Notice {i}",
            "internal_date": datetime.now(UTC),
        }
        for i in range(5)
    ]

    completed_job = await execute_manual_import_job(db_session, job, sample_batch)
    assert completed_job.status == "cancelled"
    assert "cancellation" in str(completed_job.safe_error_message).lower()
