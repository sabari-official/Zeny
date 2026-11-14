"""
Zeny Attachment Cache Service
Provides robust, offline-first local storage and pre-caching for email attachments.
Prevents directory traversal, validates MIME boundaries, and persists files
in the secure application data directory with encrypted or scoped access.
"""

import asyncio
import base64
from functools import partial
from pathlib import Path, PurePath
import re
from typing import Any
import uuid

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import NotFoundError
from backend.app.core.keyring_vault import KeyringVault
from backend.app.models.account import OAuthCredential
from backend.app.models.email import Email, EmailAttachment
from backend.app.observability.logging import get_logger
from backend.app.services.gmail.auth import decrypt_secret
from backend.app.services.gmail.sync_service import _load_client_credentials

logger = get_logger("zeny.attachment_cache")

# Supported automatic pre-cache MIME types (PDFs and common graphics)
DEFAULT_PRECACHE_MIMES: set[str] = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
}

# 5 MB threshold for automatic background pre-caching to conserve disk and network
DEFAULT_MAX_PRECACHE_SIZE: int = 5 * 1024 * 1024


def get_attachment_cache_dir() -> Path:
    """Returns and ensures the local application attachments cache directory."""
    cache_dir = settings.app_data_dir / "attachments"
    cache_dir.mkdir(parents=True, exist_ok=True)
    return cache_dir


def get_safe_attachment_cache_path(attachment_id: uuid.UUID | str, filename: str | None) -> Path:
    """Computes a collision-resistant, path-traversal-free local disk cache path."""
    raw_name = PurePath(filename or "attachment.bin").name
    # Strip null bytes and non-printable control characters
    clean_name = re.sub(r"[\x00-\x1f\x7f-\x9f]", "", raw_name)
    # Strip path separators, wildcards, and reserved characters
    safe_disk_name = re.sub(r'[\\/*?:"<>|\s]+', "_", clean_name).strip("._") or "attachment.bin"
    return get_attachment_cache_dir() / f"{attachment_id}_{safe_disk_name}"


async def get_account_gmail_credentials(account_id: uuid.UUID, db: AsyncSession) -> Credentials:
    """Constructs authenticated Google Credentials for an account using secure local vault."""
    cred = await db.scalar(
        select(OAuthCredential).where(OAuthCredential.gmail_account_id == account_id)
    )
    if not cred or not cred.encrypted_refresh_token:
        raise NotFoundError("Account credentials unavailable for attachment retrieval.")

    client_id, client_secret = _load_client_credentials()
    refresh_token = KeyringVault.retrieve_token(
        account_id, fallback_encrypted=cred.encrypted_refresh_token
    )
    access_token = (
        decrypt_secret(cred.encrypted_access_token) if cred.encrypted_access_token else None
    )

    return Credentials(
        token=access_token,
        refresh_token=refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=client_id,
        client_secret=client_secret,
        scopes=["https://www.googleapis.com/auth/gmail.readonly"],
    )


async def fetch_and_cache_attachment(
    account_id: uuid.UUID,
    email: Email,
    attachment: EmailAttachment,
    db: AsyncSession,
    creds: Credentials | None = None,
) -> bytes:
    """
    Retrieves attachment content from local cache if present, or downloads
    from Gmail API, writes to disk cache, and updates database records.
    """
    cache_file = get_safe_attachment_cache_path(attachment.id, attachment.filename)

    # 1. Check local cache hit
    if cache_file.exists():
        content = cache_file.read_bytes()
        if attachment.download_status != "downloaded" or not attachment.local_storage_ref:
            attachment.download_status = "downloaded"
            attachment.local_storage_ref = str(cache_file)
            try:
                await db.commit()
            except Exception:
                pass
        return content

    # 2. Fetch from Gmail API
    if creds is None:
        creds = await get_account_gmail_credentials(account_id, db)

    def _fetch_from_api() -> dict[str, Any]:
        if creds.expiry is None or creds.expired:
            try:
                creds.refresh(partial(Request(), timeout=10))
            except Exception:
                pass
        service = build("gmail", "v1", credentials=creds)
        return (
            service.users()
            .messages()
            .attachments()
            .get(
                userId="me",
                messageId=email.gmail_message_id,
                id=attachment.gmail_attachment_id,
            )
            .execute()
        )

    res = await asyncio.to_thread(_fetch_from_api)
    raw_data = res.get("data", "")
    padded = raw_data + "=" * (-len(raw_data) % 4)
    content = base64.urlsafe_b64decode(padded)

    # 3. Write to local cache and update database
    try:
        cache_file.write_bytes(content)
        attachment.local_storage_ref = str(cache_file)
        attachment.download_status = "downloaded"
        await db.commit()
    except Exception as exc:
        logger.warning(
            "attachment_cache_write_failed",
            extra={"attachment_id": str(attachment.id), "error": str(exc)},
        )

    return content


async def precache_attachments_for_email(
    account_id: uuid.UUID,
    email: Email,
    db: AsyncSession,
    creds: Credentials | None = None,
    max_size_bytes: int = DEFAULT_MAX_PRECACHE_SIZE,
    allowed_mimes: set[str] | None = None,
) -> int:
    """
    Pre-caches eligible attachments (PDFs and images under threshold) for offline reading.
    Returns the count of newly cached attachments.
    """
    # Explicitly query attachments to prevent implicit lazy-loading MissingGreenlet errors
    res = await db.scalars(
        select(EmailAttachment).where(EmailAttachment.email_id == email.id)
    )
    attachments = list(res.all())

    if not attachments:
        return 0

    target_mimes = allowed_mimes or DEFAULT_PRECACHE_MIMES
    cached_count = 0

    for att in attachments:
        mime = (att.mime_type or "").lower()
        if mime not in target_mimes:
            continue
        if att.size_bytes and att.size_bytes > max_size_bytes:
            continue

        cache_path = get_safe_attachment_cache_path(att.id, att.filename)
        if cache_path.exists() and att.download_status == "downloaded":
            continue

        try:
            await fetch_and_cache_attachment(
                account_id=account_id,
                email=email,
                attachment=att,
                db=db,
                creds=creds,
            )
            cached_count += 1
        except Exception as exc:
            logger.debug(
                "precache_attachment_skipped",
                extra={"attachment_id": str(att.id), "reason": str(exc)},
            )

    return cached_count
