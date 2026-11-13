import base64

import httpx
from cryptography.fernet import Fernet

from backend.app.core.config import settings
from backend.app.core.errors import AppError

TOKEN_KEY_SERVICE = "ZenyDesktopMailbox"
TOKEN_KEY_USERNAME = "oauth-token-encryption-key"
LEGACY_TOKEN_KEY_SERVICE = "gmail-ai-agent"


def _get_fernet_key() -> bytes:
    """
    Load a stable token key from explicit configuration or the OS credential store.

    The API session secret is intentionally not used here because it rotates with
    the sidecar process and would make persisted OAuth tokens unreadable.
    """
    configured_key = settings.token_encryption_key_reference
    if configured_key:
        # Preserve support for a passphrase in configuration while deriving the
        # exact key length Fernet requires.
        import hashlib

        return base64.urlsafe_b64encode(hashlib.sha256(configured_key.encode("utf-8")).digest())

    try:
        import keyring

        stored_key = keyring.get_password(TOKEN_KEY_SERVICE, TOKEN_KEY_USERNAME)
        if not stored_key:
            legacy_key = keyring.get_password(LEGACY_TOKEN_KEY_SERVICE, TOKEN_KEY_USERNAME)
            if legacy_key:
                stored_key = legacy_key
                try:
                    keyring.set_password(TOKEN_KEY_SERVICE, TOKEN_KEY_USERNAME, stored_key)
                except Exception:
                    pass
            else:
                stored_key = Fernet.generate_key().decode("ascii")
                keyring.set_password(TOKEN_KEY_SERVICE, TOKEN_KEY_USERNAME, stored_key)
        # Validate the stored value now so a broken/edited credential fails closed.
        Fernet(stored_key.encode("ascii"))
        return stored_key.encode("ascii")
    except Exception as exc:
        raise AppError(
            "TOKEN_KEY_UNAVAILABLE",
            "The OS credential store is unavailable; OAuth tokens cannot be stored safely.",
            status_code=503,
        ) from exc


def encrypt_secret(raw_value: str) -> str:
    """Encrypts a sensitive credential or token before persisting to disk/DB."""
    if not raw_value:
        return ""
    f = Fernet(_get_fernet_key())
    return f.encrypt(raw_value.encode("utf-8")).decode("utf-8")


def decrypt_secret(encrypted_value: str) -> str:
    """Decrypts a stored credential for backend-only use."""
    if not encrypted_value:
        return ""
    f = Fernet(_get_fernet_key())
    try:
        return f.decrypt(encrypted_value.encode("utf-8")).decode("utf-8")
    except Exception as e:
        raise AppError("DECRYPTION_FAILED", "Failed to decrypt stored token credential") from e


async def revoke_google_token(token: str) -> bool:
    """Try Google's token revocation endpoint with a short, bounded request."""
    if not token:
        return False
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(5.0, connect=3.0)) as client:
            response = await client.post(
                "https://oauth2.googleapis.com/revoke",
                data={"token": token},
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        return response.status_code == 200
    except httpx.HTTPError:
        return False
