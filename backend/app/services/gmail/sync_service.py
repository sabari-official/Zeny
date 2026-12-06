"""Gmail Ingestion & OAuth Sync Service.

Handles:
- Interactive OAuth authorization with Google consent screen (InstalledAppFlow)
- Token persistence and AES encryption
- Live Gmail API fetching (inbox, threads, bodies, attachments)
- Idempotent ingestion into PostgreSQL via ingest_email_record
"""

import asyncio
import json
import uuid
from datetime import UTC, datetime
from email.utils import getaddresses, parseaddr
from functools import partial
from typing import Any

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import AppError, NotFoundError, PolicyViolationError
from backend.app.core.keyring_vault import KeyringVault
from backend.app.models.account import (
    AppUser,
    GmailAccount,
    LocalProfile,
    OAuthCredential,
    SyncCheckpoint,
)
from backend.app.models.jobs import ProcessingJob
from backend.app.observability.logging import get_logger
from backend.app.services.gmail.auth import decrypt_secret, encrypt_secret
from backend.app.services.gmail.parser import parse_gmail_payload
from backend.app.services.sync.ingestion import ingest_email_record

logger = get_logger("services.gmail_sync")

GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send"
GMAIL_SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.modify",
]


def _normalize_token_expiry(expiry: datetime | None) -> datetime | None:
    """Normalize Google token expiry timestamps for timezone-aware DB columns."""
    if expiry is None:
        return None
    if expiry.tzinfo is None:
        return expiry.replace(tzinfo=UTC)
    return expiry.astimezone(UTC)


def _google_token_expiry(expiry: datetime | None) -> datetime | None:
    """Google auth expects naive UTC datetimes for backward compatibility."""
    normalized = _normalize_token_expiry(expiry)
    return normalized.replace(tzinfo=None) if normalized else None


def _load_client_credentials() -> tuple[str, str]:
    config_path = settings.google_oauth_client_config_path
    if not config_path or not config_path.exists() or config_path.is_dir():
        raise PolicyViolationError("Google OAuth client secrets file is not configured or missing.")

    with open(config_path, encoding="utf-8") as f:
        data = json.load(f)
    cfg = data.get("installed") or data.get("web", {})
    client_id = cfg.get("client_id")
    client_secret = cfg.get("client_secret")
    if not client_id or not client_secret:
        raise PolicyViolationError("Invalid client_secret.json: missing client_id or client_secret")
    return client_id, client_secret


async def authorize_account_flow(
    db: AsyncSession,
    include_send: bool = False,
) -> dict[str, Any]:
    """
    Launches Google OAuth consent in the user's browser via InstalledAppFlow,
    exchanges code for tokens, and saves OAuthCredential. Import and sync are
    separate, user-initiated jobs and are never started during account linking.
    """
    config_path = settings.google_oauth_client_config_path
    if not config_path or not config_path.exists():
        raise PolicyViolationError("OAuth client secret file not found.")

    requested_scopes = [*GMAIL_SCOPES]
    if include_send:
        requested_scopes.append(GMAIL_SEND_SCOPE)

    def _run_flow() -> Any:
        flow = InstalledAppFlow.from_client_secrets_file(
            str(config_path),
            scopes=requested_scopes,
        )
        return flow.run_local_server(port=0, prompt="consent")

    logger.info("oauth_flow_started")
    try:
        creds = await asyncio.to_thread(_run_flow)
    except Exception as exc:
        logger.warning("oauth_consent_cancelled_or_failed", error=str(exc))
        raise AppError("OAUTH_CANCELLED", f"Google authentication was cancelled or failed: {str(exc)}") from exc

    # 1. Fetch user profile from Gmail API to get the authentic verified email
    try:
        service = build("gmail", "v1", credentials=creds)
        profile = await asyncio.to_thread(service.users().getProfile(userId="me").execute)
        email_address = profile.get("emailAddress", "").strip().lower()
    except Exception as exc:
        from googleapiclient.errors import HttpError

        if isinstance(exc, HttpError):
            err_msg = ""
            try:
                err_content = json.loads(exc.content.decode("utf-8"))
                err_msg = err_content.get("error", {}).get("message", "")
            except Exception:
                err_msg = str(exc)

            if "has not been used in project" in err_msg or "is disabled" in err_msg:
                raise PolicyViolationError(
                    "Gmail API is disabled in your Google Cloud Project (1087527250168). "
                    "Enable the Gmail API in Google Cloud Console under APIs & Services, then retry."
                ) from exc
            if "insufficient" in err_msg.lower() or "permission" in err_msg.lower():
                raise PolicyViolationError(
                    "Permission not granted. During sign-in, allow the requested Gmail read access."
                ) from exc
            raise AppError(
                "GMAIL_API_ERROR", f"Google API error ({exc.resp.status}): {err_msg}"
            ) from exc
        raise AppError("OAUTH_FAILED", f"Could not retrieve Gmail profile: {str(exc)}") from exc

    if not email_address:
        raise AppError("OAUTH_FAILED", "Could not retrieve verified email address from Google.")

    granted_scopes = sorted(set(requested_scopes).intersection(creds.scopes or requested_scopes))

    local_profile = await db.get(LocalProfile, settings.local_profile_id)
    if local_profile is None:
        local_profile = LocalProfile(
            id=settings.local_profile_id,
            display_name="Personal profile",
        )
        db.add(local_profile)
        await db.flush()

    # 2. Find or create AppUser
    user_stmt = select(AppUser).where(AppUser.email == email_address)
    user_res = await db.execute(user_stmt)
    user = user_res.scalar_one_or_none()
    if not user:
        user = AppUser(email=email_address, full_name=email_address.split("@")[0])
        db.add(user)
        await db.flush()

    # 3. Find or create GmailAccount
    acc_stmt = select(GmailAccount).where(
        GmailAccount.user_id == user.id,
        GmailAccount.email_address == email_address,
    )
    acc_res = await db.execute(acc_stmt)
    account = acc_res.scalar_one_or_none()
    if not account:
        account = GmailAccount(
            user_id=user.id,
            profile_id=settings.local_profile_id,
            email_address=email_address,
            status="active",
            granted_scopes=granted_scopes,
        )
        db.add(account)
        await db.flush()
    else:
        if account.profile_id not in {None, settings.local_profile_id}:
            raise PolicyViolationError("This Gmail account is already linked to another local profile.")
        account.profile_id = settings.local_profile_id
        account.status = "active"
        account.granted_scopes = granted_scopes
        await db.flush()

    # 4. Save OAuthCredential with encrypted tokens
    cred_stmt = select(OAuthCredential).where(OAuthCredential.gmail_account_id == account.id)
    cred_res = await db.execute(cred_stmt)
    cred = cred_res.scalar_one_or_none()

    enc_refresh = encrypt_secret(creds.refresh_token or "")
    enc_access = encrypt_secret(creds.token or "")

    if creds.refresh_token:
        KeyringVault.store_token(account.id, creds.refresh_token)

    if not cred:
        cred = OAuthCredential(
            gmail_account_id=account.id,
            encrypted_refresh_token=enc_refresh,
            encrypted_access_token=enc_access,
            access_token_expires_at=_normalize_token_expiry(creds.expiry),
        )
        db.add(cred)
    else:
        if creds.refresh_token:
            cred.encrypted_refresh_token = enc_refresh
        cred.encrypted_access_token = enc_access
        cred.access_token_expires_at = _normalize_token_expiry(creds.expiry)

    await db.commit()
    await db.refresh(account)

    return {
        "status": "authorized",
        "account_id": str(account.id),
        "email_address": account.email_address,
        "synced_messages": 0,
        "import_required": True,
    }


async def fetch_and_ingest_messages(
    db: AsyncSession,
    account_id: uuid.UUID,
    max_results: int = 100,
    page_token: str | None = None,
    job_id: uuid.UUID | None = None,
    page_token_out: list[str | None] | None = None,
    ignore_checkpoint: bool = False,
) -> int:
    """Fetches real messages from Gmail API for the authorized account and stores them in DB."""
    # 1. Fetch account and credentials
    acc_stmt = select(GmailAccount).where(
        GmailAccount.id == account_id,
        GmailAccount.profile_id == settings.local_profile_id,
        GmailAccount.status == "active",
    )
    acc_res = await db.execute(acc_stmt)
    account = acc_res.scalar_one_or_none()
    if not account:
        raise NotFoundError(f"Account '{account_id}' not found")

    cred_stmt = select(OAuthCredential).where(OAuthCredential.gmail_account_id == account_id)
    cred_res = await db.execute(cred_stmt)
    cred = cred_res.scalar_one_or_none()
    if not cred:
        raise PolicyViolationError(
            f"Account '{account.email_address}' has not completed Google OAuth consent. Please click Authorize."
        )

    client_id, client_secret = _load_client_credentials()
    refresh_token = KeyringVault.retrieve_token(
        account_id, fallback_encrypted=cred.encrypted_refresh_token, decrypt_func=decrypt_secret
    )
    access_token = decrypt_secret(cred.encrypted_access_token) if cred.encrypted_access_token else None

    chk_stmt = select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id == account_id)
    chk_res = await db.execute(chk_stmt)
    existing_checkpoint = chk_res.scalar_one_or_none()
    start_history_id = existing_checkpoint.history_id if (existing_checkpoint and not ignore_checkpoint) else None

    creds = Credentials(
        token=access_token,
        refresh_token=refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=client_id,
        client_secret=client_secret,
        scopes=account.granted_scopes or GMAIL_SCOPES,
        expiry=_google_token_expiry(cred.access_token_expires_at),
    )

    def _sync_worker() -> tuple[
        list[dict[str, Any]],
        str | None,
        str | None,
        str | None,
        datetime | None,
        str | None,
    ]:
        # Legacy credentials have no stored expiry; refresh once to establish a
        # known-valid access token. Keep refresh bounded and out of the event loop.
        if creds.expiry is None or creds.expired:
            try:
                creds.refresh(partial(Request(), timeout=10))
            except Exception as exc:
                logger.warning("gmail_token_refresh_failed", error_type=type(exc).__name__)
                raise AppError(
                    "GMAIL_AUTH_REFRESH_FAILED",
                    "Gmail authorization expired. Reconnect this account and try again.",
                    status_code=401,
                ) from exc

        service = build("gmail", "v1", credentials=creds)

        # Retrieve profile historyId if available
        current_history_id: str | None = None
        try:
            users_res = service.users()
            if hasattr(users_res, "getProfile"):
                p = users_res.getProfile(userId="me").execute()
                current_history_id = str(p.get("historyId", "")) if p.get("historyId") else None
        except Exception:
            pass

        raw_msg_refs = []
        next_page = None
        used_incremental_history = False

        if start_history_id:
            try:
                users_res = service.users()
                if hasattr(users_res, "history"):
                    hist_kwargs: dict[str, Any] = {
                        "userId": "me",
                        "startHistoryId": start_history_id,
                        "maxResults": max_results,
                    }
                    if page_token:
                        hist_kwargs["pageToken"] = page_token
                    hist_resp = users_res.history().list(**hist_kwargs).execute()
                    hist_records = hist_resp.get("history", [])
                    seen_ids: set[str] = set()
                    for h in hist_records:
                        for ma in h.get("messagesAdded", []):
                            m = ma.get("message")
                            if m and m.get("id") and m.get("id") not in seen_ids:
                                seen_ids.add(m.get("id"))
                                raw_msg_refs.append(m)
                        for m in h.get("messages", []):
                            if m and m.get("id") and m.get("id") not in seen_ids:
                                seen_ids.add(m.get("id"))
                                raw_msg_refs.append(m)
                    next_page = hist_resp.get("nextPageToken")
                    if hist_resp.get("historyId"):
                        current_history_id = str(hist_resp["historyId"])
                    used_incremental_history = True
            except Exception as hist_err:
                status_code = getattr(getattr(hist_err, "resp", None), "status", None)
                err_msg = str(hist_err).lower()
                is_stale_or_quota_history = (
                    status_code in {400, 403, 404, 410}
                    or "history id not found" in err_msg
                    or "historyid not found" in err_msg
                    or "notfound" in type(hist_err).__name__.lower()
                    or "ratelimitexceeded" in err_msg
                    or "quota exceeded" in err_msg
                    or "query cost" in err_msg
                )
                if is_stale_or_quota_history:
                    logger.warning(
                        "gmail_history_fallback_to_messages_list",
                        start_history_id=start_history_id,
                        reason=str(hist_err),
                    )
                    raw_msg_refs = []
                    used_incremental_history = False
                else:
                    raise

        # If not using incremental history or if history was stale and fell back:
        if not used_incremental_history:
            list_kwargs: dict[str, Any] = {"userId": "me", "maxResults": max_results}
            if page_token:
                list_kwargs["pageToken"] = page_token

            list_resp = service.users().messages().list(**list_kwargs).execute()
            raw_msg_refs = list_resp.get("messages", [])
            next_page = list_resp.get("nextPageToken")

        full_msgs = []
        if raw_msg_refs:
            import threading
            import time
            from concurrent.futures import ThreadPoolExecutor

            thread_local = threading.local()

            def get_thread_service():
                if not hasattr(thread_local, "service"):
                    thread_local.service = build("gmail", "v1", credentials=creds)
                return thread_local.service

            def _fetch_single(ref_id: str) -> dict[str, Any] | None:
                delay = 0.5
                thread_service = get_thread_service()
                for _attempt in range(4):
                    try:
                        return thread_service.users().messages().get(userId="me", id=ref_id, format="full").execute()
                    except Exception as e:
                        err_str = str(e).lower()
                        status_code = getattr(getattr(e, "resp", None), "status", None)
                        if status_code in (429, 500, 503) or "rate limit" in err_str or "quota" in err_str:
                            time.sleep(delay)
                            delay *= 2
                            continue
                        logger.warning(
                            "fetch_single_msg_failed",
                            msg_id=ref_id,
                            error_type=type(e).__name__,
                        )
                        return None
                return None

            # Keep Gmail download and parsing work gentle on low-core laptops.
            # This limits concurrency, not the number of messages synchronized.
            workers = min(1, max(1, len(raw_msg_refs)))
            with ThreadPoolExecutor(max_workers=workers) as executor:
                fetched_results = list(executor.map(_fetch_single, [r["id"] for r in raw_msg_refs if r.get("id")]))
                full_msgs = [m for m in fetched_results if m is not None]

            if not full_msgs and raw_msg_refs:
                raise AppError(
                    "GMAIL_MESSAGE_FETCH_FAILED",
                    "A message could not be fetched. No messages from this batch were imported; retry the manual sync.",
                    status_code=502,
                )
        return (
            full_msgs,
            next_page,
            current_history_id,
            creds.token,
            creds.expiry,
            creds.refresh_token,
        )

    (
        raw_messages,
        next_page_token,
        history_id,
        access_token,
        expiry,
        updated_refresh_token,
    ) = await asyncio.to_thread(_sync_worker)

    # Persist refreshed credentials before parsing/ingesting mail so a later
    # message-processing failure does not discard a successful token rotation.
    if access_token:
        cred.encrypted_access_token = encrypt_secret(access_token)
    cred.access_token_expires_at = _normalize_token_expiry(expiry)
    if updated_refresh_token and updated_refresh_token != refresh_token:
        cred.encrypted_refresh_token = encrypt_secret(updated_refresh_token)
        KeyringVault.store_token(account_id, updated_refresh_token)
    await db.commit()

    # Ingest messages into PostgreSQL
    ingested_count = 0
    for raw in raw_messages:
        gmail_msg_id = raw.get("id", "")
        thread_id = raw.get("threadId", gmail_msg_id)
        internal_date_ms = int(raw.get("internalDate", 0))
        internal_date = (
            datetime.fromtimestamp(internal_date_ms / 1000, tz=UTC) if internal_date_ms > 0 else datetime.now(UTC)
        )
        labels = raw.get("labelIds", ["INBOX"])
        snippet = raw.get("snippet", "")

        # Extract headers
        payload = raw.get("payload", {})
        headers_list = payload.get("headers", [])
        headers = {h.get("name", "").lower(): h.get("value", "") for h in headers_list}

        subject = headers.get("subject", "(No subject)")
        from_hdr = headers.get("from", "")
        from_name, from_addr = parseaddr(from_hdr)
        if not from_addr:
            from_addr = from_hdr

        to_hdr = headers.get("to", "")
        to_recipients = getaddresses([to_hdr])
        recipients = [{"type": "to", "name": name, "address": addr} for name, addr in to_recipients if addr]

        cc_hdr = headers.get("cc", "")
        if cc_hdr:
            cc_recipients = getaddresses([cc_hdr])
            recipients.extend([{"type": "cc", "name": name, "address": addr} for name, addr in cc_recipients if addr])

        bcc_hdr = headers.get("bcc", "")
        if bcc_hdr:
            bcc_recipients = getaddresses([bcc_hdr])
            recipients.extend([{"type": "bcc", "name": name, "address": addr} for name, addr in bcc_recipients if addr])

        # Parse text/HTML body & attachments
        parsed_payload = parse_gmail_payload(payload)

        await ingest_email_record(
            session=db,
            account_id=account.id,
            gmail_message_id=gmail_msg_id,
            gmail_thread_id=thread_id,
            internal_date=internal_date,
            from_name=from_name,
            from_address=from_addr,
            subject=subject,
            snippet=snippet,
            body_text=parsed_payload["body_text"],
            body_html_sanitized=parsed_payload["body_html_sanitized"],
            provider_labels=labels,
            recipients=recipients,
            attachments=parsed_payload["attachments"],
        )
        ingested_count += 1

    # Update checkpoint
    now_utc = datetime.now(UTC)
    chk_stmt = select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id == account.id)
    chk_res = await db.execute(chk_stmt)
    checkpoint = chk_res.scalar_one_or_none()
    if not checkpoint:
        checkpoint = SyncCheckpoint(
            gmail_account_id=account.id,
            history_id=history_id,
            last_successful_sync_at=now_utc,
            last_attempt_at=now_utc,
        )
        db.add(checkpoint)
    else:
        if history_id:
            checkpoint.history_id = history_id
        checkpoint.last_successful_sync_at = now_utc
        checkpoint.last_attempt_at = now_utc
        checkpoint.last_error_code = None

    # Update job progress and checkpoint token if job_id provided
    if job_id:
        job = await db.get(ProcessingJob, job_id)
        if job:
            job.progress_current += ingested_count
            updated_scope = dict(job.scope_json or {})
            updated_scope["account_email"] = str(account.email_address)
            updated_scope["emails_fetched"] = ingested_count
            updated_scope["operation_title"] = "Incremental Gmail Sync"
            if next_page_token:
                updated_scope["next_page_token"] = next_page_token
            else:
                updated_scope.pop("next_page_token", None)
            job.scope_json = updated_scope

    await db.commit()

    try:
        from backend.app.services.audit.audit_service import record_audit_event

        await record_audit_event(
            db,
            action="mailbox.sync_completed",
            target_type="mailbox",
            target_id=str(account.email_address),
            result=f"{ingested_count} synced",
            actor="sync_engine",
            safe_metadata={"ingested_count": ingested_count},
        )
    except Exception:
        pass

    if page_token_out is not None:
        page_token_out.clear()
        page_token_out.append(next_page_token)

    logger.info(
        "sync_completed",
        account_id=str(account.id),
        ingested=ingested_count,
        has_more=bool(next_page_token),
    )
    return ingested_count


async def full_historical_sync(
    db: AsyncSession,
    account_id: uuid.UUID,
    max_pages: int = 20,
    page_size: int = 100,
    job_id: uuid.UUID | None = None,
) -> int:
    """Performs multi-page historical batch ingestion with persistent next_page_token tracking."""
    from backend.app.models.account import SyncCheckpoint

    checkpoint_stmt = select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id == account_id)
    checkpoint_res = await db.execute(checkpoint_stmt)
    checkpoint = checkpoint_res.scalar_one_or_none()

    if checkpoint and checkpoint.oldest_page_token == "COMPLETED":
        logger.info("historical_sync_already_completed", account_id=str(account_id))
        return 0

    current_page_token: str | None = checkpoint.oldest_page_token if checkpoint else None
    total_ingested = 0
    token_holder: list[str | None] = []

    for _page_idx in range(max_pages):
        token_holder.clear()
        ingested = await fetch_and_ingest_messages(
            db=db,
            account_id=account_id,
            max_results=page_size,
            page_token=current_page_token,
            job_id=job_id,
            page_token_out=token_holder,
            ignore_checkpoint=True,
        )
        total_ingested += ingested
        current_page_token = token_holder[0] if token_holder else None

        # Persist the latest page token so future syncs resume from this exact point
        chk_stmt = select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id == account_id)
        chk_res = await db.execute(chk_stmt)
        active_checkpoint = chk_res.scalar_one_or_none()
        if active_checkpoint:
            active_checkpoint.oldest_page_token = current_page_token if current_page_token else "COMPLETED"
            await db.commit()

        if not current_page_token or ingested == 0:
            break

        # Courteous pause between batches to prevent Google per-minute quota limits
        await asyncio.sleep(0.5)

    return total_ingested


fetch_and_ingest_historical_batch = full_historical_sync
