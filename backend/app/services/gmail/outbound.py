import asyncio
import base64
import re
import uuid
from email.message import EmailMessage
from functools import partial
from typing import Any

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
        raise PolicyViolationError(f"Account '{account.email_address}' has not completed Google OAuth authorization.")

    client_id, client_secret = _load_client_credentials()
    refresh_token = KeyringVault.retrieve_token(account.id, fallback_encrypted=cred.encrypted_refresh_token)
    access_token = decrypt_secret(cred.encrypted_access_token) if cred.encrypted_access_token else None

    creds = Credentials(
        token=access_token,
        refresh_token=refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=client_id,
        client_secret=client_secret,
        scopes=[
            "https://www.googleapis.com/auth/gmail.send",
            "https://www.googleapis.com/auth/gmail.modify",
        ],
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
        message_id = res.get("id")
        if not isinstance(message_id, str) or not message_id.strip():
            raise AppError(
                "GMAIL_SEND_INVALID_RESPONSE",
                "Gmail did not confirm the sent message. Check Sent before retrying.",
                status_code=502,
            )
        return message_id, creds.token, creds.expiry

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
        http_status = getattr(getattr(exc, "resp", None), "status", None)
        if http_status == 401:
            raise AppError(
                "GMAIL_AUTH_REFRESH_FAILED",
                "Gmail sign-in has expired. Reconnect this account, then try again.",
                status_code=401,
            ) from exc
        if http_status == 403:
            raise AppError(
                "GMAIL_PERMISSION_DENIED",
                "Google denied permission to send from this account. Reconnect it and allow sending access.",
                status_code=403,
            ) from exc
        if http_status == 400:
            raise AppError(
                "GMAIL_MESSAGE_REJECTED",
                "Gmail rejected the message details. Review the recipient addresses and message, then try again.",
                status_code=400,
            ) from exc
        if http_status == 429:
            raise AppError(
                "GMAIL_RATE_LIMITED",
                "Google is limiting sends for now. Wait a little, then try again.",
                status_code=429,
            ) from exc
        if isinstance(http_status, int) and http_status >= 500:
            raise AppError(
                "GMAIL_TEMPORARILY_UNAVAILABLE",
                "Google could not confirm the send. Check Sent before trying again.",
                status_code=502,
            ) from exc
        raise AppError(
            "GMAIL_SEND_FAILED",
            "Gmail could not confirm the send. Check Sent before retrying.",
            status_code=502,
        ) from exc


async def modify_remote_gmail_labels(
    account_id: uuid.UUID,
    gmail_message_id: str,
    add_labels: list[str] | None = None,
    remove_labels: list[str] | None = None,
    db: Any = None,
) -> bool:
    """Modifies Gmail labels remotely with automatic error resilience."""
    try:
        from sqlalchemy import select

        from backend.app.models.account import OAuthCredential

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
        session=None,
        user_id: uuid.UUID | None = None,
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
            reply_text = await asyncio.wait_for(
                ModelRouter.route_chat_query(
                    user_id=user_id or uuid.uuid4(),
                    messages=[
                        {"role": "system", "content": system_instruction},
                        {"role": "user", "content": user_content},
                    ],
                    requested_model=model,
                    task_type="ai_draft_compose",
                    session=session if user_id is not None else None,
                ),
                timeout=75.0,
            )
        except AppError as exc:
            if exc.code == "OLLAMA_UNREACHABLE":
                message = (
                    "The local writing helper is not ready. Open Ollama or check the model in Settings, then try again."
                )
            elif exc.code == "OLLAMA_ERROR" and "404" in exc.message:
                message = (
                    "The selected writing model is not installed. "
                    "Choose an installed model in Settings, then try again."
                )
            elif exc.code == "GEMINI_PERMISSION_DENIED":
                message = (
                    "Google Gemini rejected your API key (HTTP 403: billing or free-tier access is not enabled "
                    "for this project). Switch to 'On this laptop' or update GEMINI_API_KEY."
                )
            elif exc.code in {"GEMINI_API_KEY_MISSING", "GEMINI_INFERENCE_FAILED"}:
                message = "Online writing help could not respond. Check the online model settings, then try again."
            elif exc.code == "OLLAMA_CALL_FAILED":
                message = "The local writing model took too long to respond. Wait a moment and try again."
            elif exc.code == "POLICY_VIOLATION":
                message = (
                    "This model is not allowed by your privacy choice. Choose a permitted model in Settings, "
                    "then try again."
                )
            else:
                message = "The writing helper could not respond. Check the model in Settings, then try again."
            raise AppError("AI_DRAFT_FAILED", message, status_code=503) from exc
        except TimeoutError as exc:
            raise AppError(
                "AI_DRAFT_FAILED",
                "The writing helper took too long to respond. Wait a moment and try again.",
                status_code=503,
            ) from exc
        except Exception as exc:
            raise AppError(
                "AI_DRAFT_FAILED",
                "The writing helper could not respond. Check the model in Settings, then try again.",
                status_code=503,
            ) from exc

        # Small local models may return the requested message without the
        # optional Subject label. Keep that useful text instead of discarding it.
        if not isinstance(reply_text, str) or not reply_text.strip():
            raise AppError(
                "AI_DRAFT_INVALID_RESPONSE",
                "The AI model returned an empty draft. Try again or use a different model.",
                status_code=502,
            )
        clean_reply = reply_text.strip()
        clean_reply = re.sub(r"^```(?:text|email|markdown)?\s*|\s*```$", "", clean_reply, flags=re.IGNORECASE).strip()
        subject_match = re.search(r"(?:^|\n)\s*Subject\s*:\s*(.+?)(?:\r?\n|$)", clean_reply, flags=re.IGNORECASE)
        if subject_match:
            subject = subject_match.group(1).strip()
            body = clean_reply[subject_match.end():].strip()
        else:
            subject = ""
            body = clean_reply
        if not body:
            raise AppError(
                "AI_DRAFT_INVALID_RESPONSE",
                "The AI returned a subject but no message text. Ask it to try again or enter the message yourself.",
                status_code=502,
            )

        return {
            "suggested_subject": subject,
            "suggested_body": body,
            "tone": tone,
        }
