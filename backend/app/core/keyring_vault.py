"""Windows DPAPI / OS Keyring Vault Integration.

Stores sensitive OAuth tokens directly in the OS Credential Manager
(Windows DPAPI backend) so plaintext tokens are never stored in SQLite or logs.
Provides seamless fallback to encrypted token column if OS keyring is unavailable.
"""

import uuid
from backend.app.observability.logging import get_logger
from backend.app.services.gmail.auth import decrypt_secret, encrypt_secret

logger = get_logger("core.keyring_vault")

SERVICE_NAME = "ZenyDesktopMailbox"


class KeyringVault:
    """Manages secret token storage in OS Credential Manager."""

    @classmethod
    def store_token(cls, account_id: uuid.UUID | str, refresh_token: str) -> None:
        """Stores token into Windows Credential Manager / OS Keyring."""
        acc_key = str(account_id)
        try:
            import keyring
            keyring.set_password(SERVICE_NAME, acc_key, refresh_token)
            logger.info("keyring_token_stored", account_id=acc_key)
        except Exception as e:
            logger.warning("keyring_store_failed_using_db_fallback", account_id=acc_key, error=str(e))

    @classmethod
    def retrieve_token(
        cls,
        account_id: uuid.UUID | str,
        fallback_encrypted: str | None = None,
        decrypt_func=None,
    ) -> str:
        """
        Retrieves token from Windows Credential Manager.
        Falls back to decrypted DB value if keyring item not found or unsupported.
        """
        acc_key = str(account_id)
        try:
            import keyring
            token = keyring.get_password(SERVICE_NAME, acc_key)
            if token and token.strip():
                return token.strip()
        except Exception as e:
            logger.warning("keyring_retrieve_failed_checking_fallback", account_id=acc_key, error=str(e))

        if fallback_encrypted:
            fn = decrypt_func or decrypt_secret
            return fn(fallback_encrypted)
        return ""

    @classmethod
    def delete_token(cls, account_id: uuid.UUID | str) -> None:
        """Removes token from OS Keyring."""
        acc_key = str(account_id)
        try:
            import keyring
            keyring.delete_password(SERVICE_NAME, acc_key)
            logger.info("keyring_token_deleted", account_id=acc_key)
        except Exception:
            pass
