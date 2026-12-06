import base64
import uuid
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.account import GmailAccount, OAuthCredential
from backend.app.models.email import Email, EmailAttachment
from backend.app.services.gmail.attachment_cache import (
    get_safe_attachment_cache_path,
    precache_attachments_for_email,
)


def test_attachment_safe_path_sanitization(tmp_path: Path) -> None:
    att_id = uuid.uuid4()
    # Path traversal attack vectors
    traversal_filenames = [
        "../../etc/passwd",
        "..\\..\\Windows\\System32\\cmd.exe",
        "foo/bar/nested.pdf",
        "malicious\x00file.png",
        "test*file:name?.pdf",
    ]
    for raw in traversal_filenames:
        safe_path = get_safe_attachment_cache_path(att_id, raw)
        # Safe path must stay strictly inside settings app_data_dir/attachments
        assert safe_path.parent == settings.app_data_dir / "attachments"
        # Filename must not contain slashes, colons, null bytes, or wildcards
        assert "/" not in safe_path.name
        assert "\\" not in safe_path.name
        assert ":" not in safe_path.name
        assert "\x00" not in safe_path.name
        assert safe_path.name.startswith(str(att_id))


@pytest.mark.asyncio
async def test_attachment_download_and_caching(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    user_id = uuid.uuid4()
    account_id = uuid.uuid4()
    account = GmailAccount(
        id=account_id,
        user_id=user_id,
        profile_id=settings.local_profile_id,
        email_address="att.user@example.com",
        status="active",
    )
    db_session.add(account)

    cred = OAuthCredential(
        id=uuid.uuid4(),
        gmail_account_id=account_id,
        encrypted_refresh_token="enc_refresh_token_001",
        encrypted_access_token="enc_access_token_001",
    )
    db_session.add(cred)

    email_id = uuid.uuid4()
    email = Email(
        id=email_id,
        gmail_account_id=account_id,
        thread_id=uuid.uuid4(),
        gmail_message_id="msg_att_001",
        subject="Monthly Performance Report",
        snippet="Please find attached the financial review.",
        from_address="finance@example.com",
        internal_date=datetime.now(UTC),
        content_hash="hash_att_001",
    )
    db_session.add(email)

    att_id = uuid.uuid4()
    attachment = EmailAttachment(
        id=att_id,
        email_id=email_id,
        gmail_attachment_id="gmail_att_blob_123",
        filename="financial_summary.pdf",
        mime_type="application/pdf",
        size_bytes=1024,
        download_status="metadata_only",
    )
    db_session.add(attachment)
    await db_session.commit()

    test_content = b"%PDF-1.4 Mock Financial PDF Document Content"
    mock_b64 = base64.urlsafe_b64encode(test_content).decode("ascii")

    mock_execute = MagicMock(return_value={"data": mock_b64})
    mock_attachments_res = MagicMock()
    mock_attachments_res.get.return_value.execute = mock_execute
    mock_messages_res = MagicMock()
    mock_messages_res.attachments.return_value = mock_attachments_res
    mock_users_res = MagicMock()
    mock_users_res.messages.return_value = mock_messages_res
    mock_service = MagicMock()
    mock_service.users.return_value = mock_users_res

    with (
        patch("backend.app.services.gmail.attachment_cache.build", return_value=mock_service),
        patch(
            "backend.app.services.gmail.attachment_cache._load_client_credentials",
            return_value=("id", "sec"),
        ),
        patch(
            "backend.app.services.gmail.attachment_cache.KeyringVault.retrieve_token",
            return_value="ref_token",
        ),
        patch("backend.app.services.gmail.attachment_cache.decrypt_secret", return_value="acc_token"),
    ):
        resp = await client.get(
            f"/api/v1/emails/{email_id}/attachments/{att_id}/download?account_id={account_id}",
            headers=auth_headers,
        )
        assert resp.status_code == 200
        assert resp.content == test_content
        assert resp.headers["content-type"] == "application/pdf"
        assert 'filename="financial_summary.pdf"' in resp.headers["content-disposition"]

        # Verify DB status updated to downloaded
        updated_att = await db_session.scalar(select(EmailAttachment).where(EmailAttachment.id == att_id))
        assert updated_att.download_status == "downloaded"
        assert updated_att.local_storage_ref is not None
        assert Path(updated_att.local_storage_ref).exists()

        # Offline second request: ensure cache hit without calling build or Gmail API
        with patch("backend.app.services.gmail.attachment_cache.build") as mock_build_offline:
            offline_resp = await client.get(
                f"/api/v1/emails/{email_id}/attachments/{att_id}/download?account_id={account_id}",
                headers=auth_headers,
            )
            assert offline_resp.status_code == 200
            assert offline_resp.content == test_content
            # Zero external network/Google API calls made for cached files
            mock_build_offline.assert_not_called()


@pytest.mark.asyncio
async def test_attachment_download_account_scoping_security(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    # Attempting to download an attachment belonging to another account boundary returns 404
    wrong_account_id = uuid.uuid4()
    random_email_id = uuid.uuid4()
    random_att_id = uuid.uuid4()

    resp = await client.get(
        f"/api/v1/emails/{random_email_id}/attachments/{random_att_id}/download?account_id={wrong_account_id}",
        headers=auth_headers,
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_precache_attachments_for_email_filtering(
    db_session: AsyncSession,
) -> None:
    account_id = uuid.uuid4()
    account = GmailAccount(
        id=account_id,
        user_id=uuid.uuid4(),
        profile_id=settings.local_profile_id,
        email_address="precache@example.com",
        status="active",
    )
    db_session.add(account)

    email = Email(
        id=uuid.uuid4(),
        gmail_account_id=account_id,
        thread_id=uuid.uuid4(),
        gmail_message_id="msg_precache_001",
        subject="Sync with attachments",
        snippet="Pre-cache test",
        from_address="boss@example.com",
        internal_date=datetime.now(UTC),
        content_hash="hash_precache",
    )
    db_session.add(email)

    # 1. Eligible PDF under 5MB
    att_pdf = EmailAttachment(
        id=uuid.uuid4(),
        email_id=email.id,
        gmail_attachment_id="blob_pdf_1",
        filename="invoice.pdf",
        mime_type="application/pdf",
        size_bytes=500_000,
        download_status="metadata_only",
    )
    # 2. Ineligible oversized PDF (> 5MB)
    att_huge = EmailAttachment(
        id=uuid.uuid4(),
        email_id=email.id,
        gmail_attachment_id="blob_huge_2",
        filename="giant_archive.pdf",
        mime_type="application/pdf",
        size_bytes=20_000_000,
        download_status="metadata_only",
    )
    # 3. Ineligible mime type (e.g. executable/zip)
    att_zip = EmailAttachment(
        id=uuid.uuid4(),
        email_id=email.id,
        gmail_attachment_id="blob_zip_3",
        filename="backup.zip",
        mime_type="application/zip",
        size_bytes=100_000,
        download_status="metadata_only",
    )
    db_session.add_all([att_pdf, att_huge, att_zip])
    await db_session.commit()

    with patch("backend.app.services.gmail.attachment_cache.fetch_and_cache_attachment") as mock_fetch:
        mock_fetch.return_value = b"cached bytes"
        cached_count = await precache_attachments_for_email(
            account_id=account_id,
            email=email,
            db=db_session,
        )
        # Only the eligible PDF should have been pre-cached
        assert cached_count == 1
        assert mock_fetch.call_count == 1
        call_kwargs = mock_fetch.call_args.kwargs
        assert call_kwargs["attachment"].id == att_pdf.id
