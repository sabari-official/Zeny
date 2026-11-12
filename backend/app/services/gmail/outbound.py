import asyncio
import base64
from email.message import EmailMessage
from typing import Any
import uuid

from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

from backend.app.core.errors import AppError, PolicyViolationError
from backend.app.core.keyring_vault import KeyringVault
from backend.app.services.ai.model_router import ModelRouter
from backend.app.services.gmail.auth import decrypt_secret
from backend.app.services.gmail.sync_service import _load_client_credentials


async def send_live_gmail_message(
    account: Any,
    cred: Any,
    to: str,
    subject: str,
    body: str,
    cc: str | None = None,
    bcc: str | None = None,
) -> str:
    """Builds an RFC 2822 MIME message and transmits it via the Gmail API."""
    if not cred or not cred.encrypted_refresh_token:
        raise PolicyViolationError(
            f"Account '{account.email_address}' has not completed Google OAuth authorization."
        )

    client_id, client_secret = _load_client_credentials()
    refresh_token = KeyringVault.retrieve_token(account.id, fallback_encrypted=cred.encrypted_refresh_token)
    access_token = decrypt_secret(cred.encrypted_access_token) if cred.encrypted_access_token else None

    creds = Credentials(
        token=access_token,
        refresh_token=refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=client_id,
        client_secret=client_secret,
        scopes=["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.modify"],
    )

    msg = EmailMessage()
    msg["To"] = to
    msg["From"] = account.email_address
    msg["Subject"] = subject
    if cc:
        msg["Cc"] = cc
    if bcc:
        msg["Bcc"] = bcc
    msg.set_content(body)

    raw_bytes = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")

    def _send() -> str:
        service = build("gmail", "v1", credentials=creds)
        res = service.users().messages().send(userId="me", body={"raw": raw_bytes}).execute()
        return res.get("id", "")

    try:
        return await asyncio.to_thread(_send)
    except Exception as exc:
        raise AppError("GMAIL_SEND_FAILED", f"Failed to send email via Gmail API: {exc}", status_code=502) from exc


async def modify_remote_gmail_labels(
    account_id: uuid.UUID,
    gmail_message_id: str,
    add_labels: list[str] | None = None,
    remove_labels: list[str] | None = None,
    db: Any = None,
) -> bool:
    """Modifies Gmail labels remotely with automatic error resilience."""
    try:
        from backend.app.models.account import OAuthCredential
        from sqlalchemy import select

        cred = await db.scalar(select(OAuthCredential).where(OAuthCredential.gmail_account_id == account_id))
        if not cred or not cred.encrypted_refresh_token:
            return False

        client_id, client_secret = _load_client_credentials()
        refresh_token = KeyringVault.retrieve_token(account_id, fallback_encrypted=cred.encrypted_refresh_token)
        access_token = decrypt_secret(cred.encrypted_access_token) if cred.encrypted_access_token else None

        creds = Credentials(
            token=access_token,
            refresh_token=refresh_token,
            token_uri="https://oauth2.googleapis.com/token",
            client_id=client_id,
            client_secret=client_secret,
            scopes=["https://www.googleapis.com/auth/gmail.modify"],
        )

        def _modify():
            service = build("gmail", "v1", credentials=creds)
            body: dict[str, Any] = {}
            if add_labels:
                body["addLabelIds"] = add_labels
            if remove_labels:
                body["removeLabelIds"] = remove_labels
            service.users().messages().modify(userId="me", id=gmail_message_id, body=body).execute()

        await asyncio.to_thread(_modify)
        return True
    except Exception:
        return False


class AIDraftAssistant:
    """AI-powered writing and reply composer.

    Assists the user in drafting, polishing, and replying to emails using local AI,
    without autonomous transmission.
    """

    @staticmethod
    async def generate_draft_response(
        prompt: str,
        tone: str = "professional",  # professional, friendly, concise, formal
        original_email_context: str | None = None,
        model: str = "llama3.2:1b",
    ) -> dict[str, str]:
        """Generate email subject and body suggestions based on intent or email context."""
        system_instruction = (
            f"You are an executive email writing assistant. Your tone is {tone}.\n"
            "Draft a clear, polite, and effective email based on the user's intent.\n"
            "Output format:\n"
            "Subject: <Subject line>\n\n"
            "<Body of email>"
        )

        user_content = f"User Request: {prompt}\n"
        if original_email_context:
            user_content += f"\nContext/Original Message:\n{original_email_context}\n"

        # Model routing strictly respects privacy mode (default local_only)
        reply_text = await ModelRouter.route_chat_query(
            user_id=uuid.uuid4(),
            messages=[
                {"role": "system", "content": system_instruction},
                {"role": "user", "content": user_content},
            ],
            requested_model=model,
            task_type="ai_draft_compose",
        )

        # Parse suggested subject and body
        subject = "Draft Response"
        body = reply_text
        if "Subject:" in reply_text:
            parts = reply_text.split("Subject:", 1)[1].split("\n", 1)
            subject = parts[0].strip()
            body = parts[1].strip() if len(parts) > 1 else ""

        return {
            "suggested_subject": subject,
            "suggested_body": body,
            "tone": tone,
        }
