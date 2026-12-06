import uuid
from datetime import UTC, datetime, timedelta
from email.utils import formataddr, getaddresses
from typing import Any, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import NotFoundError, PolicyViolationError
from backend.app.db.session import get_db
from backend.app.models.account import GmailAccount, OAuthCredential
from backend.app.models.email import Email
from backend.app.models.tasks import ActionApproval
from backend.app.services.ai.capability_registry import get_model_capability
from backend.app.services.ai.model_assignments import resolve_feature_model
from backend.app.services.gmail.outbound import AIDraftAssistant, send_live_gmail_message
from backend.app.services.tasks.approvals import ActionApprovalEngine

router = APIRouter(prefix="/compose", tags=["Email Compose & Send"])


class AIDraftRequest(BaseModel):
    intent_prompt: str = Field(..., min_length=3, max_length=2000)
    tone: Literal["professional", "friendly", "concise", "formal"] = "professional"
    account_id: uuid.UUID | None = None
    context_email_id: uuid.UUID | None = None
    privacy_mode: Literal["local_only", "cloud_allowed"] = "local_only"
    model_identifier: str | None = Field(default=None, max_length=100)


class AIDraftResponse(BaseModel):
    suggested_subject: str
    suggested_body: str
    tone: str
    model_identifier: str = "llama3.2:1b"


class SendEmailContent(BaseModel):
    account_id: uuid.UUID
    to: str = Field(..., min_length=3, max_length=255)
    subject: str = Field(..., max_length=500)
    body: str = Field(..., min_length=1, max_length=1_000_000)
    cc: str | None = Field(default=None, max_length=1000)
    bcc: str | None = Field(default=None, max_length=1000)


class StageSendApprovalRequest(SendEmailContent):
    pass


class SendEmailRequest(SendEmailContent):
    approval_id: uuid.UUID


class SendApprovalResponse(BaseModel):
    id: uuid.UUID
    status: str
    expires_at: datetime
    payload_hash: str


def _normalize_recipients(value: str | None) -> list[dict[str, str]]:
    if not value or not value.strip():
        return []
    if any(ord(char) < 32 and char not in "\t" for char in value):
        raise PolicyViolationError("Recipient fields cannot contain control characters.")
    parsed = getaddresses([value])
    if not parsed or any(
        not address
        or address.count("@") != 1
        or address.startswith("@")
        or address.endswith("@")
        or any(char.isspace() for char in address)
        for _, address in parsed
    ):
        raise PolicyViolationError("One or more email recipients are invalid.")
    return [{"name": display_name.strip(), "address": address.strip().casefold()} for display_name, address in parsed]


def _send_approval_payload(payload: SendEmailContent) -> dict[str, Any]:
    recipients = _normalize_recipients(payload.to)
    if not recipients:
        raise PolicyViolationError("At least one valid recipient is required.")
    if not payload.body.strip():
        raise PolicyViolationError("Email body cannot be empty.")
    return {
        "account_id": str(payload.account_id),
        "to": recipients,
        "cc": _normalize_recipients(payload.cc),
        "bcc": _normalize_recipients(payload.bcc),
        "subject": payload.subject.strip(),
        "body": payload.body,
    }


def _recipient_header(recipients: list[dict[str, str]]) -> str:
    return ", ".join(formataddr((recipient["name"], recipient["address"])) for recipient in recipients)


async def _get_send_account(db: AsyncSession, account_id: uuid.UUID) -> GmailAccount:
    account = await db.scalar(
        select(GmailAccount).where(
            GmailAccount.id == account_id,
            GmailAccount.profile_id == settings.local_profile_id,
            GmailAccount.status == "active",
        )
    )
    if account is None:
        raise NotFoundError("Authorized Gmail account not found for sending.")

    from backend.app.services.gmail.sync_service import GMAIL_SEND_SCOPE

    if GMAIL_SEND_SCOPE not in (account.granted_scopes or []):
        raise PolicyViolationError("This account has not authorized Gmail sending.")
    cred = await db.scalar(select(OAuthCredential).where(OAuthCredential.gmail_account_id == account.id))
    if cred is None or not cred.encrypted_refresh_token:
        raise PolicyViolationError("This account requires Google OAuth authorization before sending.")
    return account


@router.post("/send/approval", response_model=SendApprovalResponse, status_code=status.HTTP_201_CREATED)
async def stage_send_approval(
    payload: StageSendApprovalRequest,
    db: AsyncSession = Depends(get_db),
) -> SendApprovalResponse:
    """Stage an exact send payload before showing the final confirmation step."""
    account = await _get_send_account(db, payload.account_id)
    approval_payload = _send_approval_payload(payload)
    approval = await ActionApprovalEngine(db).stage_proposal(
        user_id=account.user_id,
        gmail_account_id=account.id,
        action_type="send_email",
        target_reference="compose/send",
        payload=approval_payload,
        expires_at=datetime.now(UTC) + timedelta(minutes=5),
    )
    return SendApprovalResponse(
        id=approval.id,
        status=approval.status,
        expires_at=approval.expires_at,
        payload_hash=approval.payload_hash,
    )


@router.post("/send/approval/{approval_id}/confirm", response_model=SendApprovalResponse)
async def confirm_send_approval(
    approval_id: uuid.UUID,
    payload: SendEmailContent,
    db: AsyncSession = Depends(get_db),
) -> SendApprovalResponse:
    """Confirm the exact normalized message shown in the compose review step."""
    account = await _get_send_account(db, payload.account_id)
    approval = await db.scalar(
        select(ActionApproval).where(
            ActionApproval.id == approval_id,
            ActionApproval.user_id == account.user_id,
            ActionApproval.gmail_account_id == account.id,
            ActionApproval.action_type == "send_email",
            ActionApproval.target_reference == "compose/send",
        )
    )
    if approval is None:
        raise NotFoundError("Send approval not found for this account.")
    approved = await ActionApprovalEngine(db).approve_proposal(
        user_id=account.user_id,
        approval_id=approval.id,
        payload=_send_approval_payload(payload),
    )
    return SendApprovalResponse(
        id=approved.id,
        status=approved.status,
        expires_at=approved.expires_at,
        payload_hash=approved.payload_hash,
    )


@router.post("/ai-draft", response_model=AIDraftResponse)
async def generate_ai_email_draft(
    payload: AIDraftRequest,
    db: AsyncSession = Depends(get_db),
) -> AIDraftResponse:
    """Use local AI to write or polish an email draft from user prompt."""
    context_text = None
    account = None
    if payload.account_id:
        account = await db.scalar(
            select(GmailAccount).where(
                GmailAccount.id == payload.account_id,
                GmailAccount.profile_id == settings.local_profile_id,
                GmailAccount.status == "active",
            )
        )
        if account is None:
            raise NotFoundError("Gmail account not found.")

    if payload.context_email_id:
        if payload.account_id is None:
            raise PolicyViolationError("An account scope is required when drafting from an email.")
        result = await db.execute(
            select(Email).where(
                Email.id == payload.context_email_id,
                Email.gmail_account_id == payload.account_id,
            )
        )
        email_rec = result.scalar_one_or_none()
        if email_rec is None:
            raise NotFoundError("Email not found in the selected account.")
        context_text = f"Subject: {email_rec.subject}\nFrom: {email_rec.from_address}\n{email_rec.body_text}"

    model_to_use = resolve_feature_model(
        "writing_model",
        requested_model=payload.model_identifier,
        privacy_mode=payload.privacy_mode,
    )
    if payload.privacy_mode == "cloud_allowed":
        if settings.ai_privacy_mode != "cloud_allowed":
            raise PolicyViolationError("System is configured for local-only AI; cloud email drafting is disabled.")
    capability = get_model_capability(model_to_use)
    if capability is None or capability.supports_embeddings:
        raise PolicyViolationError("Choose a writing model in Settings.")
    if not capability.is_local and (
        settings.ai_privacy_mode != "cloud_allowed" or payload.privacy_mode != "cloud_allowed"
    ):
        raise PolicyViolationError("This online model needs online AI enabled for this request.")

    draft = await AIDraftAssistant.generate_draft_response(
        prompt=payload.intent_prompt,
        tone=payload.tone,
        original_email_context=context_text,
        model=model_to_use,
        session=db if account else None,
        user_id=account.user_id if account else None,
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
    """Sends an email only with an approved, exact, single-use payload."""

    account = await _get_send_account(db, payload.account_id)
    cred = await db.scalar(select(OAuthCredential).where(OAuthCredential.gmail_account_id == account.id))
    assert cred is not None

    approval_payload = _send_approval_payload(payload)
    approval = await db.scalar(
        select(ActionApproval).where(
            ActionApproval.id == payload.approval_id,
            ActionApproval.user_id == account.user_id,
            ActionApproval.gmail_account_id == account.id,
            ActionApproval.action_type == "send_email",
            ActionApproval.target_reference == "compose/send",
        )
    )
    if approval is None:
        raise NotFoundError("Approved message not found for this account.")
    await ActionApprovalEngine(db).consume_approval(
        user_id=account.user_id,
        approval_id=approval.id,
        payload=approval_payload,
    )

    msg_id = await send_live_gmail_message(
        account=account,
        cred=cred,
        to=_recipient_header(approval_payload["to"]),
        subject=approval_payload["subject"],
        body=payload.body,
        cc=_recipient_header(approval_payload["cc"]) or None,
        bcc=_recipient_header(approval_payload["bcc"]) or None,
        db=db,
    )

    # Store the accepted send locally for the Sent view and conversation history.
    try:
        from datetime import UTC, datetime
        from email.utils import getaddresses

        from backend.app.services.sync.ingestion import ingest_email_record

        recipients = [
            {"type": "to", "name": name or None, "address": addr} for name, addr in getaddresses([payload.to]) if addr
        ]
        if payload.cc:
            recipients.extend(
                [
                    {"type": "cc", "name": name or None, "address": addr}
                    for name, addr in getaddresses([payload.cc])
                    if addr
                ]
            )
        if payload.bcc:
            recipients.extend(
                [
                    {"type": "bcc", "name": name or None, "address": addr}
                    for name, addr in getaddresses([payload.bcc])
                    if addr
                ]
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
