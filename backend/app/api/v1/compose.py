import uuid
from typing import Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import ForbiddenError, NotFoundError, PolicyViolationError
from backend.app.db.session import get_db
from backend.app.models.account import GmailAccount, OAuthCredential
from backend.app.models.email import Email
from backend.app.services.gmail.outbound import AIDraftAssistant, send_live_gmail_message

router = APIRouter(prefix="/compose", tags=["Email Compose & Send"])


class AIDraftRequest(BaseModel):
    intent_prompt: str = Field(..., min_length=3, max_length=2000)
    tone: Literal["professional", "friendly", "concise", "formal"] = "professional"
    account_id: uuid.UUID | None = None
    context_email_id: uuid.UUID | None = None
    privacy_mode: Literal["local_only", "cloud_allowed"] = "local_only"


class AIDraftResponse(BaseModel):
    suggested_subject: str
    suggested_body: str
    tone: str
    model_identifier: str = "llama3.2:1b"


class SendEmailRequest(BaseModel):
    account_id: uuid.UUID
    to: str = Field(..., min_length=3, max_length=255)
    subject: str = Field(..., max_length=500)
    body: str = Field(..., min_length=1)
    cc: str | None = None
    bcc: str | None = None
    confirmed: bool = Field(..., description="Explicit user confirmation required")


@router.post("/ai-draft", response_model=AIDraftResponse)
async def generate_ai_email_draft(
    payload: AIDraftRequest,
    db: AsyncSession = Depends(get_db),
) -> AIDraftResponse:
    """Use local AI to write or polish an email draft from user prompt."""
    context_text = None
    if payload.context_email_id:
        if payload.account_id is None:
            raise PolicyViolationError("An account scope is required when drafting from an email.")
        account = await db.scalar(
            select(GmailAccount).where(
                GmailAccount.id == payload.account_id,
                GmailAccount.profile_id == settings.local_profile_id,
                GmailAccount.status == "active",
            )
        )
        if account is None:
            raise NotFoundError("Email not found in the selected account.")
        result = await db.execute(
            select(Email).where(
                Email.id == payload.context_email_id,
                Email.gmail_account_id == payload.account_id,
            )
        )
        email_rec = result.scalar_one_or_none()
        if email_rec is None:
            raise NotFoundError("Email not found in the selected account.")
        context_text = (
            f"Subject: {email_rec.subject}\nFrom: {email_rec.from_address}\n{email_rec.body_text}"
        )

    model_to_use = settings.ollama_chat_model
    if payload.privacy_mode == "cloud_allowed":
        if settings.ai_privacy_mode != "cloud_allowed":
            raise PolicyViolationError(
                "System is strictly configured in local_only mode. Cloud email drafting is disabled."
            )
        model_to_use = "gemini-2.5-flash"

    draft = await AIDraftAssistant.generate_draft_response(
        prompt=payload.intent_prompt,
        tone=payload.tone,
        original_email_context=context_text,
        model=model_to_use,
    )

    return AIDraftResponse(
        suggested_subject=draft["suggested_subject"],
        suggested_body=draft["suggested_body"],
        tone=draft["tone"],
        model_identifier=model_to_use,
    )


class SendEmailResponse(BaseModel):
    status: str
    gmail_message_id: str
    recipient: str


@router.post("/send", response_model=SendEmailResponse)
async def send_email(
    payload: SendEmailRequest,
    db: AsyncSession = Depends(get_db),
) -> SendEmailResponse:
    """Sends an outbound email through the Gmail API with explicit user confirmation."""
    if not payload.confirmed:
        raise PolicyViolationError("Explicit user confirmation is required before transmitting email.")

    account = await db.scalar(
        select(GmailAccount).where(
            GmailAccount.id == payload.account_id,
            GmailAccount.profile_id == settings.local_profile_id,
            GmailAccount.status == "active",
        )
    )
    if not account:
        raise NotFoundError("Authorized Gmail account not found for sending.")

    cred = await db.scalar(
        select(OAuthCredential).where(OAuthCredential.gmail_account_id == account.id)
    )
    if not cred:
        raise PolicyViolationError("This account requires Google OAuth authorization before sending.")

    msg_id = await send_live_gmail_message(
        account=account,
        cred=cred,
        to=payload.to,
        subject=payload.subject,
        body=payload.body,
        cc=payload.cc,
        bcc=payload.bcc,
        db=db,
    )

    # Ingest the sent message locally so it appears in the Sent box and conversation history immediately
    try:
        from datetime import UTC, datetime
        from email.utils import getaddresses
        from backend.app.services.sync.ingestion import ingest_email_record

        recipients = [
            {"type": "to", "name": name or None, "address": addr}
            for name, addr in getaddresses([payload.to])
            if addr
        ]
        if payload.cc:
            recipients.extend(
                [{"type": "cc", "name": name or None, "address": addr} for name, addr in getaddresses([payload.cc]) if addr]
            )
        if payload.bcc:
            recipients.extend(
                [{"type": "bcc", "name": name or None, "address": addr} for name, addr in getaddresses([payload.bcc]) if addr]
            )

        await ingest_email_record(
            session=db,
            account_id=account.id,
            gmail_message_id=msg_id,
            gmail_thread_id=msg_id,
            internal_date=datetime.now(UTC),
            from_name=account.email_address.split("@")[0],
            from_address=account.email_address,
            subject=payload.subject,
            snippet=payload.body[:200],
            body_text=payload.body,
            body_html_sanitized=f"<p>{payload.body}</p>",
            provider_labels=["SENT"],
            recipients=recipients,
            attachments=[],
        )
        await db.commit()
    except Exception:
        pass

    return SendEmailResponse(
        status="sent",
        gmail_message_id=msg_id,
        recipient=payload.to,
    )
