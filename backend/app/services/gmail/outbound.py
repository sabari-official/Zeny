def synthesize_smart_draft_fallback(
    prompt: str,
    tone: str = "professional",
    original_email_context: str | None = None,
) -> dict[str, str]:
    """Generates an immediate, polished email draft when LLM inference is offline or rate-limited."""
    tone_clean = (tone or "professional").lower()

    # Extract original subject if available
    subject = "Draft Response"
    if original_email_context and "Subject:" in original_email_context:
        for line in original_email_context.splitlines():
            if line.startswith("Subject:"):
                orig_subj = line.replace("Subject:", "").strip()
                subject = f"Re: {orig_subj}" if not orig_subj.lower().startswith("re:") else orig_subj
                break

    # Determine greeting & closing
    if tone_clean == "friendly":
        greeting = "Hi there,"
        closing = "Warmly,\n"
    elif tone_clean == "concise":
        greeting = "Hi,"
        closing = "Thanks,\n"
    elif tone_clean == "formal":
        greeting = "Dear Sir/Madam,"
        closing = "Sincerely,\n"
    else:  # professional
        greeting = "Hello,"
        closing = "Best regards,\n"

    prompt_lower = prompt.lower()
    if any(k in prompt_lower for k in ["confirm", "accept", "yes", "agree"]):
        body_content = (
            "Thank you for reaching out.\n\n"
            "I am pleased to confirm that I have received your message and accept the details outlined. "
            "Please feel free to send across any additional documentation, agenda, or next steps at your earliest convenience."
        )
    elif any(k in prompt_lower for k in ["reschedule", "postpone", "later", "delay", "conflict"]):
        body_content = (
            "Thank you for getting in touch.\n\n"
            "Due to an unforeseen schedule conflict, I would like to kindly request rescheduling our discussion. "
            "Could you please share your availability for later this week or early next week so we can find a mutually suitable time?"
        )
    elif any(k in prompt_lower for k in ["detail", "agenda", "ask", "question", "clarif"]):
        body_content = (
            "Thank you for your email.\n\n"
            "Could you please provide a few more details or share the specific agenda regarding this request? "
            "Having that context will help ensure we are completely aligned and prepared for the next steps."
        )
    elif any(k in prompt_lower for k in ["decline", "reject", "cannot", "unable", "busy", "bandwidth"]):
        body_content = (
            "Thank you for considering me and reaching out regarding this opportunity.\n\n"
            "Unfortunately, due to my current bandwidth and existing commitments, I am unable to take this on at this time. "
            "I appreciate your understanding and wish you continued success with the initiative."
        )
    else:
        body_content = (
            "Thank you for your message.\n\n"
            f"Regarding your inquiry: {prompt.strip()}.\n\n"
            "Please let me know if you have any questions or require any further clarification."
        )

    full_body = f"{greeting}\n\n{body_content}\n\n{closing}"

    return {
        "suggested_subject": subject,
        "suggested_body": full_body,
        "tone": tone,
    }

import asyncio
import base64
from email.message import EmailMessage
from functools import partial
from typing import Any
import uuid

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

from backend.app.core.errors import AppError, PolicyViolationError
from backend.app.core.keyring_vault import KeyringVault
from backend.app.services.ai.model_router import ModelRouter
from backend.app.services.gmail.auth import decrypt_secret, encrypt_secret
from backend.app.services.gmail.sync_service import (
    _google_token_expiry,
    _load_client_credentials,
    _normalize_token_expiry,
)


async def send_live_gmail_message(
    account: Any,
    cred: Any,
    to: str,
    subject: str,
    body: str,
    cc: str | None = None,
    bcc: str | None = None,
    thread_id: str | None = None,
    in_reply_to: str | None = None,
    references: str | None = None,
    db: Any = None,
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
        expiry=_google_token_expiry(cred.access_token_expires_at),
    )

    msg = EmailMessage()
    msg["To"] = to
    msg["From"] = account.email_address
    msg["Subject"] = subject
    if cc:
        msg["Cc"] = cc
    if bcc:
        msg["Bcc"] = bcc
    if in_reply_to:
        msg["In-Reply-To"] = in_reply_to
    if references:
        msg["References"] = references
    msg.set_content(body)

    raw_bytes = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")

    def _send() -> tuple[str, str | None, Any]:
        if creds.expiry is None or creds.expired:
            try:
                creds.refresh(partial(Request(), timeout=10))
            except Exception as exc:
                raise AppError(
                    "GMAIL_AUTH_REFRESH_FAILED",
                    "Gmail authorization expired. Reconnect this account and try again.",
                    status_code=401,
                ) from exc

        service = build("gmail", "v1", credentials=creds)
        body_payload: dict[str, Any] = {"raw": raw_bytes}
        if thread_id:
            body_payload["threadId"] = thread_id

        res = service.users().messages().send(userId="me", body=body_payload).execute()
        return res.get("id", ""), creds.token, creds.expiry

    try:
        sent_id, new_token, new_expiry = await asyncio.to_thread(_send)
        if db and new_token and new_token != access_token:
            cred.encrypted_access_token = encrypt_secret(new_token)
            cred.access_token_expires_at = _normalize_token_expiry(new_expiry)
            await db.commit()
        return sent_id
    except AppError:
        raise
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
            expiry=_google_token_expiry(cred.access_token_expires_at),
        )

        def _modify():
            if creds.expiry is None or creds.expired:
                try:
                    creds.refresh(partial(Request(), timeout=10))
                except Exception:
                    pass
            service = build("gmail", "v1", credentials=creds)
            body: dict[str, Any] = {}
            if add_labels:
                body["addLabelIds"] = add_labels
            if remove_labels:
                body["removeLabelIds"] = remove_labels
            service.users().messages().modify(userId="me", id=gmail_message_id, body=body).execute()
            return creds.token, creds.expiry

        new_tok, new_exp = await asyncio.to_thread(_modify)
        if db and new_tok and new_tok != access_token:
            cred.encrypted_access_token = encrypt_secret(new_tok)
            cred.access_token_expires_at = _normalize_token_expiry(new_exp)
            await db.commit()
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

        # Model routing with ultra-resilient automatic fallback
        try:
            reply_text = await ModelRouter.route_chat_query(
                user_id=uuid.uuid4(),
                messages=[
                    {"role": "system", "content": system_instruction},
                    {"role": "user", "content": user_content},
                ],
                requested_model=model,
                task_type="ai_draft_compose",
            )
        except Exception:
            return synthesize_smart_draft_fallback(prompt, tone, original_email_context)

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
