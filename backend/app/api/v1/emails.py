import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.errors import NotFoundError
from backend.app.core.ownership import get_profile_account
from backend.app.db.repositories.email_repository import EmailRepository
from backend.app.db.session import get_db

router = APIRouter(tags=["Emails"])


class EmailListItem(BaseModel):
    id: str
    gmail_account_id: str
    thread_id: str
    from_name: str | None
    from_address: str
    subject: str | None
    snippet: str | None
    internal_date: str
    is_unread: bool
    is_starred: bool
    provider_labels: list[str]
    ai_category: str | None = None
    ai_subcategory: str | None = None
    ai_priority: str | None = None
    ai_intent: str | None = None
    ai_summary: str | None = None
    is_urgent: bool = False
    needs_reply_soon: bool = False
    is_action_required: bool = False


class EmailDetailResponse(EmailListItem):
    body_text: str | None
    body_html_sanitized: str | None
    recipients: list[dict[str, Any]]
    attachments: list[dict[str, Any]]
    suggested_replies: list[str] = []


class ThreadResponse(BaseModel):
    id: str
    gmail_thread_id: str
    subject_normalized: str | None
    messages: list[EmailListItem]


from sqlalchemy import select
from backend.app.models.account import GmailAccount
from backend.app.models.email import Email
from backend.app.services.gmail.outbound import modify_remote_gmail_labels
from backend.app.services.ai.email_intelligence import EmailIntelligenceService


def _serialize_email_item(e: Email) -> EmailListItem:
    return EmailListItem(
        id=str(e.id),
        gmail_account_id=str(e.gmail_account_id),
        thread_id=str(e.thread_id),
        from_name=e.from_name,
        from_address=e.from_address,
        subject=e.subject,
        snippet=e.snippet,
        internal_date=e.internal_date.isoformat(),
        is_unread=e.is_unread,
        is_starred=e.is_starred,
        provider_labels=e.provider_labels or [],
        ai_category=e.ai_category,
        ai_subcategory=e.ai_subcategory,
        ai_priority=e.ai_priority,
        ai_intent=e.ai_intent,
        ai_summary=e.ai_summary,
        is_urgent=e.is_urgent,
        needs_reply_soon=e.needs_reply_soon,
        is_action_required=e.is_action_required,
    )


@router.get("/emails/unified", response_model=list[EmailListItem])
async def list_unified_emails(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    unread_only: bool = Query(False),
    q: str | None = Query(None, max_length=200),
    category: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
) -> list[EmailListItem]:
    """Retrieves paginated emails globally unified across all authorized Gmail accounts."""
    accts_res = await db.execute(
        select(GmailAccount.id).where(
            GmailAccount.profile_id == settings.local_profile_id,
            GmailAccount.status == "active",
        )
    )
    account_ids = accts_res.scalars().all()
    if not account_ids:
        return []

    stmt = select(Email).where(Email.gmail_account_id.in_(account_ids))
    if unread_only:
        stmt = stmt.where(Email.is_unread.is_(True))
    if category:
        stmt = stmt.where(Email.ai_category == category)
    if q and q.strip():
        import re
        from sqlalchemy import text
        clean_q = re.sub(r"[^\w\s]", "", q.strip())
        if clean_q:
            try:
                match_expr = " AND ".join(f'"{word}"*' for word in clean_q.split() if word)
                fts_res = await db.execute(
                    text("SELECT email_id FROM emails_fts WHERE emails_fts MATCH :match_expr LIMIT 200"),
                    {"match_expr": match_expr},
                )
                matching_ids = [row[0] for row in fts_res.fetchall()]
                if matching_ids:
                    stmt = stmt.where(Email.id.in_(matching_ids))
                else:
                    pattern = f"%{clean_q}%"
                    stmt = stmt.where(
                        (Email.subject.ilike(pattern))
                        | (Email.from_name.ilike(pattern))
                        | (Email.from_address.ilike(pattern))
                        | (Email.snippet.ilike(pattern))
                    )
            except Exception:
                pattern = f"%{clean_q}%"
                stmt = stmt.where(
                    (Email.subject.ilike(pattern))
                    | (Email.from_name.ilike(pattern))
                    | (Email.from_address.ilike(pattern))
                    | (Email.snippet.ilike(pattern))
                )
    stmt = stmt.order_by(Email.internal_date.desc()).offset(offset).limit(limit)
    res = await db.execute(stmt)
    return [_serialize_email_item(e) for e in res.scalars().all()]


@router.patch("/emails/{email_id}/toggle-star")
async def toggle_star_status(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Toggles email starred state locally and syncs label to Gmail API."""
    email = await db.scalar(
        select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id)
    )
    if not email:
        raise NotFoundError("Email not found.")

    new_state = not email.is_starred
    email.is_starred = new_state
    labels = list(email.provider_labels or [])
    if new_state and "STARRED" not in labels:
        labels.append("STARRED")
    elif not new_state and "STARRED" in labels:
        labels.remove("STARRED")
    email.provider_labels = labels
    await db.commit()

    # Sync to live Gmail
    await modify_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=email.gmail_message_id,
        add_labels=["STARRED"] if new_state else None,
        remove_labels=["STARRED"] if not new_state else None,
        db=db,
    )
    return {"status": "ok", "email_id": str(email_id), "is_starred": new_state}


@router.patch("/emails/{email_id}/toggle-read")
async def toggle_read_status(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Toggles email read/unread state locally and syncs to Gmail API."""
    email = await db.scalar(
        select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id)
    )
    if not email:
        raise NotFoundError("Email not found.")

    new_unread = not email.is_unread
    email.is_unread = new_unread
    labels = list(email.provider_labels or [])
    if new_unread and "UNREAD" not in labels:
        labels.append("UNREAD")
    elif not new_unread and "UNREAD" in labels:
        labels.remove("UNREAD")
    email.provider_labels = labels
    await db.commit()

    # Sync to live Gmail
    await modify_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=email.gmail_message_id,
        add_labels=["UNREAD"] if new_unread else None,
        remove_labels=["UNREAD"] if not new_unread else None,
        db=db,
    )
    return {"status": "ok", "email_id": str(email_id), "is_unread": new_unread}


@router.post("/emails/{email_id}/archive")
async def archive_email(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Archives an email by removing it from the INBOX."""
    email = await db.scalar(
        select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id)
    )
    if not email:
        raise NotFoundError("Email not found.")

    labels = list(email.provider_labels or [])
    if "INBOX" in labels:
        labels.remove("INBOX")
    email.provider_labels = labels
    await db.commit()

    await modify_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=email.gmail_message_id,
        remove_labels=["INBOX"],
        db=db,
    )
    return {"status": "ok", "email_id": str(email_id), "archived": True}


@router.post("/emails/{email_id}/trash")
async def trash_email(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Moves an email to trash."""
    email = await db.scalar(
        select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id)
    )
    if not email:
        raise NotFoundError("Email not found.")

    labels = list(email.provider_labels or [])
    if "TRASH" not in labels:
        labels.append("TRASH")
    if "INBOX" in labels:
        labels.remove("INBOX")
    email.provider_labels = labels
    await db.commit()

    await modify_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=email.gmail_message_id,
        add_labels=["TRASH"],
        remove_labels=["INBOX"],
        db=db,
    )
    return {"status": "ok", "email_id": str(email_id), "trashed": True}


@router.get("/emails/{email_id}/summary")
async def get_email_ai_summary(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Generates on-demand smart summary and suggested reply options."""
    email = await db.scalar(
        select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id)
    )
    if not email:
        raise NotFoundError("Email not found.")

    # Generate or return cached analysis
    analysis = await EmailIntelligenceService.analyze_email(
        subject=email.subject,
        from_name=email.from_name,
        from_address=email.from_address,
        snippet=email.snippet,
        body_text=email.body_text,
    )

    # Cache update
    email.ai_summary = analysis["summary"]
    email.ai_category = analysis["category"]
    email.ai_subcategory = analysis["subcategory"]
    email.ai_priority = analysis["priority"]
    email.ai_intent = analysis["intent"]
    await db.commit()

    return {
        "email_id": str(email.id),
        "summary": analysis["summary"],
        "category": analysis["category"],
        "subcategory": analysis["subcategory"],
        "priority": analysis["priority"],
        "intent": analysis["intent"],
        "suggested_replies": analysis["suggested_replies"],
    }


@router.get("/emails", response_model=list[EmailListItem])
async def list_emails(
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    unread_only: bool = Query(False),
    q: str | None = Query(None, max_length=200),
    db: AsyncSession = Depends(get_db),
) -> list[EmailListItem]:
    """Lists emails strictly scoped to the explicitly selected account."""
    if await get_profile_account(db, account_id) is None:
        return []
    repo = EmailRepository(db)
    emails = await repo.list_emails(
        account_id=account_id,
        limit=limit,
        offset=offset,
        unread_only=unread_only,
        search_query=q.strip() if q and q.strip() else None,
    )
    return [_serialize_email_item(e) for e in emails]


@router.get("/emails/{email_id}", response_model=EmailDetailResponse)
async def get_email(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    db: AsyncSession = Depends(get_db),
) -> EmailDetailResponse:
    """Retrieves full email details, verifying account ownership."""
    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Email not found for the selected account.")
    repo = EmailRepository(db)
    email = await repo.get_email_by_id(account_id=account_id, email_id=email_id)

    suggested_replies = [
        "Thank you for reaching out. I'll review and get back to you.",
        "Received and confirmed. Thank you!",
        "Could you please provide a few more details on this?",
    ]

    return EmailDetailResponse(
        id=str(email.id),
        gmail_account_id=str(email.gmail_account_id),
        thread_id=str(email.thread_id),
        from_name=email.from_name,
        from_address=email.from_address,
        subject=email.subject,
        snippet=email.snippet,
        internal_date=email.internal_date.isoformat(),
        is_unread=email.is_unread,
        is_starred=email.is_starred,
        provider_labels=email.provider_labels or [],
        ai_category=email.ai_category,
        ai_subcategory=email.ai_subcategory,
        ai_priority=email.ai_priority,
        ai_intent=email.ai_intent,
        ai_summary=email.ai_summary,
        is_urgent=email.is_urgent,
        needs_reply_soon=email.needs_reply_soon,
        is_action_required=email.is_action_required,
        body_text=email.body_text,
        body_html_sanitized=email.body_html_sanitized,
        recipients=[
            {
                "type": r.recipient_type,
                "name": r.display_name,
                "address": r.email_address,
            }
            for r in email.recipients
        ],
        attachments=[
            {
                "id": str(a.id),
                "filename": a.filename,
                "mime_type": a.mime_type,
                "size_bytes": a.size_bytes,
            }
            for a in email.attachments
        ],
        suggested_replies=suggested_replies,
    )


@router.get("/threads/{thread_id}", response_model=ThreadResponse)
async def get_thread(
    thread_id: uuid.UUID,
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    db: AsyncSession = Depends(get_db),
) -> ThreadResponse:
    """Retrieves thread conversation history scoped to account."""
    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Thread not found for the selected account.")
    repo = EmailRepository(db)
    thread = await repo.get_thread_by_id(account_id=account_id, thread_id=thread_id)
    return ThreadResponse(
        id=str(thread.id),
        gmail_thread_id=thread.gmail_thread_id,
        subject_normalized=thread.subject_normalized,
        messages=[
            EmailListItem(
                id=str(m.id),
                gmail_account_id=str(m.gmail_account_id),
                thread_id=str(m.thread_id),
                from_name=m.from_name,
                from_address=m.from_address,
                subject=m.subject,
                snippet=m.snippet,
                internal_date=m.internal_date.isoformat(),
                is_unread=m.is_unread,
                is_starred=m.is_starred,
                provider_labels=m.provider_labels,
            )
            for m in thread.messages
        ],
    )


@router.get("/emails/{email_id}/attachments/{attachment_id}/download")
async def download_email_attachment(
    email_id: uuid.UUID,
    attachment_id: uuid.UUID,
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    db: AsyncSession = Depends(get_db),
):
    """Downloads or streams attachment binary from disk or Gmail API."""
    import base64
    from fastapi.responses import Response
    from backend.app.models.email import EmailAttachment
    from backend.app.models.account import OAuthCredential
    from backend.app.core.keyring_vault import KeyringVault
    from backend.app.services.gmail.auth import decrypt_secret
    from backend.app.services.gmail.sync_service import _load_client_credentials
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build

    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Account not found.")

    email = await db.scalar(
        select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id)
    )
    if not email:
        raise NotFoundError("Email not found.")

    attachment = await db.scalar(
        select(EmailAttachment).where(
            EmailAttachment.id == attachment_id,
            EmailAttachment.email_id == email_id,
        )
    )
    if not attachment:
        raise NotFoundError("Attachment not found.")

    # Check local cache first
    cache_dir = settings.app_data_dir / "attachments"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_file = cache_dir / f"{attachment.id}_{attachment.filename}"

    if cache_file.exists():
        content = cache_file.read_bytes()
    else:
        cred = await db.scalar(
            select(OAuthCredential).where(OAuthCredential.gmail_account_id == account_id)
        )
        if not cred or not cred.encrypted_refresh_token:
            raise NotFoundError("Account credentials unavailable for attachment fetch.")

        client_id, client_secret = _load_client_credentials()
        refresh_token = KeyringVault.retrieve_token(account_id, fallback_encrypted=cred.encrypted_refresh_token)
        access_token = decrypt_secret(cred.encrypted_access_token) if cred.encrypted_access_token else None

        creds = Credentials(
            token=access_token,
            refresh_token=refresh_token,
            token_uri="https://oauth2.googleapis.com/token",
            client_id=client_id,
            client_secret=client_secret,
            scopes=["https://www.googleapis.com/auth/gmail.readonly"],
        )
        service = build("gmail", "v1", credentials=creds)
        res = service.users().messages().attachments().get(
            userId="me",
            messageId=email.gmail_message_id,
            id=attachment.gmail_attachment_id,
        ).execute()

        raw_data = res.get("data", "")
        content = base64.urlsafe_b64decode(raw_data)
        # Cache for offline access
        try:
            cache_file.write_bytes(content)
            attachment.local_storage_ref = str(cache_file)
            attachment.download_status = "downloaded"
            await db.commit()
        except Exception:
            pass

    safe_filename = attachment.filename.replace('"', "").replace("\n", "").replace("\r", "")
    return Response(
        content=content,
        media_type=attachment.mime_type or "application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_filename}"',
        },
    )
