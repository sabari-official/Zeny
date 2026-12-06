import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import AppError, ForbiddenError, NotFoundError, PolicyViolationError
from backend.app.core.keyring_vault import KeyringVault
from backend.app.db.repositories.job_repository import JobRepository
from backend.app.db.session import get_db
from backend.app.models.account import GmailAccount, OAuthCredential, SyncCheckpoint
from backend.app.observability.logging import get_logger
from backend.app.services.gmail.auth import decrypt_secret, revoke_google_token

router = APIRouter(prefix="/accounts", tags=["Accounts"])
logger = get_logger("api.accounts")


def _sync_failure_code(error: Exception) -> str:
    """Return a useful, non-sensitive category for mailbox sync failures."""
    if isinstance(error, AppError):
        if error.code in {"GMAIL_AUTH_REFRESH_FAILED", "POLICY_VIOLATION"}:
            return error.code

    response = getattr(error, "resp", None)
    status_code = getattr(response, "status", None)
    if status_code == 401:
        return "GMAIL_AUTH_REFRESH_FAILED"
    if status_code == 403:
        return "GMAIL_PERMISSION_DENIED"
    if status_code == 429:
        return "GMAIL_RATE_LIMITED"
    if isinstance(status_code, int) and status_code >= 500:
        return "GMAIL_TEMPORARILY_UNAVAILABLE"
    if isinstance(error, (TimeoutError, ConnectionError)):
        return "NETWORK_ERROR"
    return "SYNC_FAILED"


def _sync_failure_message(error_code: str) -> str:
    messages = {
        "GMAIL_AUTH_REFRESH_FAILED": "Gmail sign-in has expired. Reconnect this account, then check again.",
        "POLICY_VIOLATION": "Gmail access needs attention. Reconnect this account and allow mail access.",
        "GMAIL_PERMISSION_DENIED": "Google denied mail access. Reconnect this account and allow the requested access.",
        "GMAIL_RATE_LIMITED": "Google is limiting requests for now. Zeny will retry later.",
        "GMAIL_TEMPORARILY_UNAVAILABLE": "Google is temporarily unavailable. Zeny will retry later.",
        "NETWORK_ERROR": "Zeny could not reach Gmail. Check your internet connection and try again.",
    }
    return messages.get(error_code, "The mail check could not finish. Select Check now to retry.")


class AccountResponse(BaseModel):
    id: str
    email_address: str
    status: str
    granted_scopes: list[str]
    has_oauth_token: bool = False


class CredentialsStatusResponse(BaseModel):
    google_oauth_configured: bool
    config_path: str | None
    client_id: str | None
    accounts_count: int
    accounts: list[AccountResponse]


class OAuthAuthorizationRequest(BaseModel):
    include_send: bool = False


class ConnectDirectRequest(BaseModel):
    email_address: str = Field(..., description="Gmail address to register/connect")
    full_name: str | None = None


class UpdateCredentialsPathRequest(BaseModel):
    config_path: str


class ImportRequest(BaseModel):
    start_date: str | None = None
    end_date: str | None = None
    labels: list[str] = Field(default_factory=lambda: ["INBOX"])
    idempotency_key: str
    confirmed: bool = True


class JobCreatedResponse(BaseModel):
    job_id: str
    status: str
    idempotency_key: str
    safe_error_code: str | None = None
    safe_error_message: str | None = None


@router.get("/credentials_status", response_model=CredentialsStatusResponse)
async def get_credentials_status(
    db: AsyncSession = Depends(get_db),
) -> CredentialsStatusResponse:
    """Checks .env and backend OAuth configuration state."""
    raw_path = settings.google_oauth_client_config_path
    if not raw_path or not raw_path.exists():
        from backend.app.core.config import resolve_oauth_client_config_path

        discovered = resolve_oauth_client_config_path()
        if discovered:
            settings.google_oauth_client_config_path = discovered
            raw_path = discovered

    path_str = str(raw_path) if raw_path else None
    configured = bool(raw_path and raw_path.exists() and not raw_path.is_dir())

    client_id = None
    if configured and raw_path:
        try:
            import json

            with open(raw_path, encoding="utf-8") as f:
                data = json.load(f)
                client_id = data.get("installed", {}).get("client_id") or data.get("web", {}).get("client_id")
        except Exception:
            pass

    stmt = select(GmailAccount).where(
        GmailAccount.profile_id == settings.local_profile_id,
        GmailAccount.status != "deleted",
    )
    result = await db.execute(stmt)
    accounts = []
    for acc in result.scalars().all():
        cred_stmt = select(OAuthCredential).where(OAuthCredential.gmail_account_id == acc.id)
        c_res = await db.execute(cred_stmt)
        accounts.append(
            AccountResponse(
                id=str(acc.id),
                email_address=acc.email_address,
                status=acc.status,
                granted_scopes=acc.granted_scopes,
                has_oauth_token=c_res.scalar_one_or_none() is not None,
            )
        )

    masked_cid = f"{client_id[:8]}••••••••{client_id[-8:]}" if client_id and len(client_id) > 16 else client_id

    return CredentialsStatusResponse(
        google_oauth_configured=configured,
        config_path=path_str,
        client_id=masked_cid,
        accounts_count=len(accounts),
        accounts=accounts,
    )


@router.post("/connect_direct", response_model=AccountResponse)
async def connect_direct_account() -> AccountResponse:
    """Refuse unverified account registration; Google OAuth must verify ownership."""
    raise ForbiddenError("Direct Gmail registration is disabled. Connect an account through Google OAuth.")


@router.post("/update_credentials_path")
async def update_credentials_path(payload: UpdateCredentialsPathRequest) -> dict[str, Any]:
    """Updates OAuth client configuration path in backend memory after rigorous validation."""
    import json
    from pathlib import Path

    raw_input = payload.config_path.strip()
    if not raw_input:
        raise PolicyViolationError("OAuth configuration path cannot be empty.")

    p = Path(raw_input).resolve()
    if not p.exists() or not p.is_file():
        raise NotFoundError(f"OAuth credentials file not found at '{raw_input}'")

    if p.suffix.lower() != ".json":
        raise PolicyViolationError("OAuth credentials configuration file must be a JSON file (.json).")

    try:
        stat_res = p.stat()
        if stat_res.st_size > 1024 * 1024:
            raise PolicyViolationError("OAuth credentials configuration file exceeds the 1 MiB limit.")
        with open(p, encoding="utf-8") as f:
            data = json.load(f)
    except PolicyViolationError:
        raise
    except Exception as exc:
        raise PolicyViolationError(
            f"OAuth credentials configuration file contains invalid JSON: {type(exc).__name__}"
        ) from exc

    if not isinstance(data, dict):
        raise PolicyViolationError("OAuth credentials JSON root must be an object.")

    app_type_config = data.get("installed") or data.get("web")
    if not isinstance(app_type_config, dict):
        raise PolicyViolationError("OAuth credentials JSON must contain an 'installed' or 'web' client configuration.")

    client_id = app_type_config.get("client_id")
    client_secret = app_type_config.get("client_secret")
    if not client_id or not client_secret:
        raise PolicyViolationError("OAuth credentials JSON must contain both 'client_id' and 'client_secret'.")

    settings.google_oauth_client_config_path = p
    try:
        import shutil

        app_data_copy = settings.app_data_dir / "google_oauth_client.json"
        settings.app_data_dir.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, app_data_copy)
    except Exception:
        pass
    return {"status": "ok", "config_path": str(p), "exists": True}


@router.get("", response_model=list[AccountResponse])
async def list_accounts(db: AsyncSession = Depends(get_db)) -> list[AccountResponse]:
    """Lists authorized Gmail accounts. Never exposes stored tokens or credentials."""
    stmt = select(GmailAccount).where(
        GmailAccount.profile_id == settings.local_profile_id,
        GmailAccount.status != "deleted",
    )
    result = await db.execute(stmt)
    accounts = []
    for acc in result.scalars().all():
        cred_stmt = select(OAuthCredential).where(OAuthCredential.gmail_account_id == acc.id)
        c_res = await db.execute(cred_stmt)
        accounts.append(
            AccountResponse(
                id=str(acc.id),
                email_address=acc.email_address,
                status=acc.status,
                granted_scopes=acc.granted_scopes,
                has_oauth_token=c_res.scalar_one_or_none() is not None,
            )
        )
    return accounts


@router.post("/authorize_oauth")
async def start_oauth_flow_and_authorize(
    payload: OAuthAuthorizationRequest | None = None,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Connects a Gmail account. Import remains a separate explicit action."""
    from backend.app.services.gmail.sync_service import authorize_account_flow

    res = await authorize_account_flow(
        db=db,
        include_send=bool(payload and payload.include_send),
    )
    try:
        from backend.app.services.audit.audit_service import record_audit_event

        await record_audit_event(
            db,
            action="account.oauth_authorized",
            target_type="account",
            target_id=res.get("email_address", "google_oauth"),
            result="success",
            actor="user",
        )
    except Exception:
        pass
    return res


@router.post("/sync_all")
async def sync_all_accounts_endpoint(
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Syncs all active accounts that have OAuth credentials."""
    stmt = select(GmailAccount).where(
        GmailAccount.profile_id == settings.local_profile_id,
        GmailAccount.status == "active",
    )
    res = await db.execute(stmt)
    active_accs = res.scalars().all()

    from backend.app.services.gmail.sync_service import (
        fetch_and_ingest_historical_batch,
        fetch_and_ingest_messages,
    )

    results = []
    for acc in active_accs:
        cred_stmt = select(OAuthCredential).where(OAuthCredential.gmail_account_id == acc.id)
        c_res = await db.execute(cred_stmt)
        if not c_res.scalar_one_or_none():
            results.append({"email": acc.email_address, "status": "needs_oauth"})
            continue
        try:
            # 1. Forward sync for new messages
            forward_count = await fetch_and_ingest_messages(db=db, account_id=acc.id, max_results=50)

            # 2. Backfill the next batch of up to 500 historical messages.
            backfill_count = 0
            chk_stmt = select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id == acc.id)
            chk_res = await db.execute(chk_stmt)
            chk = chk_res.scalar_one_or_none()
            if not chk or chk.oldest_page_token != "COMPLETED":
                backfill_count = await fetch_and_ingest_historical_batch(
                    db=db, account_id=acc.id, max_pages=5, page_size=100
                )

            count = forward_count + backfill_count

            results.append({"email": acc.email_address, "status": "synced", "count": count})
        except Exception as err:
            logger.warning("account_sync_failed", error_type=type(err).__name__)
            results.append(
                {
                    "email": acc.email_address,
                    "status": "error",
                    "error": "SYNC_FAILED",
                }
            )

    try:
        from backend.app.services.audit.audit_service import record_audit_event

        await record_audit_event(
            db,
            action="mailbox.sync_batch",
            target_type="mailbox",
            target_id=f"{len(results)}_accounts",
            result="completed",
            actor="user",
            safe_metadata={"accounts_count": len(results)},
        )
    except Exception:
        pass

    return {"results": results}


@router.post("/notifications_sync")
async def sync_accounts_for_notifications(
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Fetch only recent messages for scheduled desktop email notifications."""
    stmt = select(GmailAccount).where(
        GmailAccount.profile_id == settings.local_profile_id,
        GmailAccount.status == "active",
    )
    result = await db.execute(stmt)
    active_accounts = result.scalars().all()

    from backend.app.services.gmail.sync_service import fetch_and_ingest_messages

    outcomes: list[dict[str, Any]] = []
    account_targets = [(account.id, account.email_address) for account in active_accounts]
    for account_id, account_email in account_targets:
        credentials = await db.scalar(
            select(OAuthCredential).where(OAuthCredential.gmail_account_id == account_id)
        )
        if credentials is None:
            outcomes.append({"account_id": str(account_id), "status": "needs_oauth"})
            continue
        try:
            count = await fetch_and_ingest_messages(db=db, account_id=account_id, max_results=50)
        except Exception as error:
            error_code = _sync_failure_code(error)
            logger.warning(
                "notification_sync_failed",
                error_type=type(error).__name__,
                error_code=error_code,
                provider_status=getattr(getattr(error, "resp", None), "status", None),
            )
            try:
                await db.rollback()
                checkpoint = await db.scalar(
                    select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id == account_id)
                )
                attempted_at = datetime.now(UTC)
                if checkpoint is None:
                    checkpoint = SyncCheckpoint(
                        gmail_account_id=account_id,
                        last_attempt_at=attempted_at,
                        last_error_code=error_code,
                    )
                    db.add(checkpoint)
                else:
                    checkpoint.last_attempt_at = attempted_at
                    checkpoint.last_error_code = error_code
                await db.commit()
            except Exception:
                await db.rollback()
            outcomes.append(
                {
                    "account_id": str(account_id),
                    "email": account_email,
                    "status": "error",
                    "error_code": error_code,
                    "message": _sync_failure_message(error_code),
                }
            )
        else:
            outcomes.append({"account_id": str(account_id), "email": account_email, "status": "synced", "count": count})

    return {"results": outcomes}


@router.post("/deep_sync_all")
async def deep_sync_all_accounts_endpoint(
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Performs deep multi-page historical batch ingestion across all active accounts."""
    stmt = select(GmailAccount).where(
        GmailAccount.profile_id == settings.local_profile_id,
        GmailAccount.status == "active",
    )
    res = await db.execute(stmt)
    active_accs = res.scalars().all()
    from backend.app.services.gmail.sync_service import fetch_and_ingest_historical_batch

    results = []
    for acc in active_accs:
        cred_stmt = select(OAuthCredential).where(OAuthCredential.gmail_account_id == acc.id)
        c_res = await db.execute(cred_stmt)
        if not c_res.scalar_one_or_none():
            results.append({"email": acc.email_address, "status": "needs_oauth"})
            continue
        try:
            count = await fetch_and_ingest_historical_batch(db=db, account_id=acc.id, max_pages=20, page_size=100)
            results.append({"email": acc.email_address, "status": "synced", "count": count})
        except Exception as err:
            logger.warning("account_deep_sync_failed", error_type=type(err).__name__, error=str(err))
            results.append(
                {
                    "email": acc.email_address,
                    "status": "error",
                    "error": "SYNC_FAILED",
                }
            )

    return {"results": results}


@router.post("/{account_id}/disconnect", status_code=status.HTTP_200_OK)
async def disconnect_account(
    account_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Disconnects account and deletes stored credential material."""
    stmt = select(GmailAccount).where(
        GmailAccount.id == account_id,
        GmailAccount.profile_id == settings.local_profile_id,
    )
    result = await db.execute(stmt)
    acc = result.scalar_one_or_none()
    if not acc:
        raise NotFoundError(f"Account '{account_id}' not found")

    acc.status = "disconnected"
    # Delete credentials
    cred_stmt = select(OAuthCredential).where(OAuthCredential.gmail_account_id == account_id)
    cred_res = await db.execute(cred_stmt)
    cred = cred_res.scalar_one_or_none()
    token_to_revoke = ""
    if cred:
        try:
            refresh_token = KeyringVault.retrieve_token(
                account_id,
                fallback_encrypted=cred.encrypted_refresh_token,
                decrypt_func=decrypt_secret,
            )
            access_token = decrypt_secret(cred.encrypted_access_token) if cred.encrypted_access_token else ""
            token_to_revoke = refresh_token or access_token
            KeyringVault.delete_token(account_id)
        except Exception as exc:
            # Local disconnection must still succeed if the keyring or provider is unavailable.
            logger.warning("oauth_revocation_not_confirmed", error_type=type(exc).__name__)
        await db.delete(cred)

    await db.commit()

    try:
        from backend.app.services.audit.audit_service import record_audit_event

        await record_audit_event(
            db,
            action="account.disconnected",
            target_type="account",
            target_id=str(acc.email_address or account_id),
            result="revoked",
            actor="user",
        )
    except Exception:
        pass

    # Do not hold a database transaction open during the network request.
    provider_revoked = await revoke_google_token(token_to_revoke) if token_to_revoke else False
    return {
        "status": "disconnected",
        "provider_revocation": "revoked" if provider_revoked else "not_confirmed",
    }


@router.post("/{account_id}/import", response_model=JobCreatedResponse)
async def create_import_job(
    account_id: uuid.UUID,
    payload: ImportRequest,
    db: AsyncSession = Depends(get_db),
) -> JobCreatedResponse:
    """
    Creates an explicit user-initiated historical import job.
    Requires confirmed=True and client-generated idempotency_key.
    """
    if not payload.confirmed:
        raise PolicyViolationError("Historical import requires explicit user confirmation")

    # Verify account exists
    acc_stmt = select(GmailAccount).where(
        GmailAccount.id == account_id,
        GmailAccount.profile_id == settings.local_profile_id,
    )
    acc_res = await db.execute(acc_stmt)
    account = acc_res.scalar_one_or_none()
    if not account:
        raise NotFoundError(f"Account '{account_id}' not found")
    job_repo = JobRepository(db)
    job, _ = await job_repo.get_or_create_job(
        user_id=account.user_id,
        gmail_account_id=account.id,
        job_type="gmail_import",
        idempotency_key=payload.idempotency_key,
        trigger_source="user_action",
        scope_json={
            "start_date": payload.start_date,
            "end_date": payload.end_date,
            "labels": payload.labels,
        },
    )
    return JobCreatedResponse(
        job_id=str(job.id),
        status=job.status,
        idempotency_key=job.idempotency_key,
    )


@router.post("/{account_id}/sync", response_model=JobCreatedResponse)
async def create_sync_job(
    account_id: uuid.UUID,
    idempotency_key: str,
    db: AsyncSession = Depends(get_db),
) -> JobCreatedResponse:
    """
    Manual 'Sync Now' incremental sync trigger (ADR-007).
    """
    acc_stmt = select(GmailAccount).where(
        GmailAccount.id == account_id,
        GmailAccount.profile_id == settings.local_profile_id,
    )
    acc_res = await db.execute(acc_stmt)
    account = acc_res.scalar_one_or_none()
    if not account:
        raise NotFoundError(f"Account '{account_id}' not found")
    if account.status != "active":
        raise PolicyViolationError("Reconnect this Gmail account before syncing.")

    cred_stmt = select(OAuthCredential).where(OAuthCredential.gmail_account_id == account.id)
    cred_res = await db.execute(cred_stmt)
    if cred_res.scalar_one_or_none() is None:
        raise PolicyViolationError("Authorize this Gmail account before syncing.")

    job_repo = JobRepository(db)
    job, created = await job_repo.get_or_create_job(
        user_id=account.user_id,
        gmail_account_id=account.id,
        job_type="gmail_sync",
        idempotency_key=idempotency_key,
        trigger_source="user_action",
    )

    # A repeated idempotency key returns the prior result without repeating provider work.
    if created:
        import time

        from backend.app.services.gmail.sync_service import fetch_and_ingest_messages

        target_account_id = account.id
        target_account_email = account.email_address
        sync_job_id = job.id
        job = await job_repo.update_job_status(sync_job_id, "running")
        start_time = time.monotonic()
        try:
            count = await fetch_and_ingest_messages(
                db=db,
                account_id=target_account_id,
                max_results=100,
                job_id=sync_job_id,
            )
            elapsed_ms = int((time.monotonic() - start_time) * 1000)
            job.progress_current = count
            scope = dict(job.scope_json or {})
            scope["account_email"] = target_account_email
            scope["emails_fetched"] = count
            scope["duration_ms"] = elapsed_ms
            scope["operation_title"] = "Incremental Mail Sync"
            job.scope_json = scope
            await db.commit()
            job = await job_repo.update_job_status(sync_job_id, "completed")
        except Exception as err:
            error_code = _sync_failure_code(err)
            error_message = _sync_failure_message(error_code)
            logger.warning(
                "account_sync_failed",
                error_type=type(err).__name__,
                error_code=error_code,
                provider_status=getattr(getattr(err, "resp", None), "status", None),
            )
            await db.rollback()
            job = await job_repo.update_job_status(
                sync_job_id,
                "failed",
                safe_error_message=error_message,
                safe_error_code=error_code,
            )
            try:
                checkpoint = await db.scalar(
                    select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id == target_account_id)
                )
                attempted_at = datetime.now(UTC)
                if checkpoint is None:
                    checkpoint = SyncCheckpoint(
                        gmail_account_id=target_account_id,
                        last_attempt_at=attempted_at,
                        last_error_code=error_code,
                    )
                    db.add(checkpoint)
                else:
                    checkpoint.last_attempt_at = attempted_at
                    checkpoint.last_error_code = error_code
                await db.commit()
            except Exception:
                await db.rollback()

    return JobCreatedResponse(
        job_id=str(job.id),
        status=job.status,
        idempotency_key=job.idempotency_key,
        safe_error_code=job.safe_error_code,
        safe_error_message=job.safe_error_message,
    )
