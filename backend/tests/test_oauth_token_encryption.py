import httpx
import pytest

from backend.app.core.config import settings
from backend.app.core.errors import AppError
from backend.app.services.gmail.auth import decrypt_secret, encrypt_secret, revoke_google_token


def test_token_encryption_and_decryption_roundtrip(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verifies tokens are encrypted at rest and faithfully decrypted."""
    monkeypatch.setattr(settings, "token_encryption_key_reference", "stable-test-key")
    raw_token = "1//04DAbcXYZ-secret-oauth-refresh-token-123456"
    encrypted = encrypt_secret(raw_token)

    assert encrypted != raw_token
    assert "secret-oauth" not in encrypted

    decrypted = decrypt_secret(encrypted)
    assert decrypted == raw_token


def test_tampered_ciphertext_fails_safe(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tampered encrypted tokens must fail closed and raise AppError."""
    monkeypatch.setattr(settings, "token_encryption_key_reference", "stable-test-key")
    encrypted = encrypt_secret("some_refresh_token")
    tampered = encrypted[:-4] + "AAAA"

    with pytest.raises(AppError) as exc_info:
        decrypt_secret(tampered)
    assert exc_info.value.code == "DECRYPTION_FAILED"


def test_os_keyring_key_survives_api_session_secret_rotation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Persisted OAuth encryption must not depend on the per-launch API secret."""
    from backend.app.services.gmail import auth

    values: dict[tuple[str, str], str] = {}

    class FakeKeyring:
        @staticmethod
        def get_password(service: str, username: str) -> str | None:
            return values.get((service, username))

        @staticmethod
        def set_password(service: str, username: str, value: str) -> None:
            values[(service, username)] = value

    monkeypatch.setitem(__import__("sys").modules, "keyring", FakeKeyring)
    monkeypatch.setattr(settings, "token_encryption_key_reference", None)
    monkeypatch.setattr(settings, "local_api_session_secret", "session-one")
    encrypted = auth.encrypt_secret("persistent-refresh-token")

    monkeypatch.setattr(settings, "local_api_session_secret", "session-two")
    assert auth.decrypt_secret(encrypted) == "persistent-refresh-token"


@pytest.mark.asyncio
@pytest.mark.parametrize(("status_code", "expected"), [(200, True), (400, False)])
async def test_google_token_revocation_uses_bounded_form_request(
    monkeypatch: pytest.MonkeyPatch,
    status_code: int,
    expected: bool,
) -> None:
    from backend.app.services.gmail import auth

    captured: dict[str, object] = {}

    class FakeResponse:
        def __init__(self, status: int) -> None:
            self.status_code = status

    class FakeClient:
        def __init__(self, *, timeout: httpx.Timeout) -> None:
            captured["timeout"] = timeout

        async def __aenter__(self) -> "FakeClient":
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def post(self, url: str, **kwargs: object) -> FakeResponse:
            captured["url"] = url
            captured["kwargs"] = kwargs
            return FakeResponse(status_code)

    monkeypatch.setattr(auth.httpx, "AsyncClient", FakeClient)
    assert await revoke_google_token("refresh-secret") is expected
    assert captured["url"] == "https://oauth2.googleapis.com/revoke"
    assert captured["kwargs"] == {
        "data": {"token": "refresh-secret"},
        "headers": {"Content-Type": "application/x-www-form-urlencoded"},
    }
    timeout = captured["timeout"]
    assert isinstance(timeout, httpx.Timeout)
    assert timeout.connect == 3.0
    assert timeout.read == 5.0


@pytest.mark.asyncio
async def test_google_token_revocation_fails_closed_on_network_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend.app.services.gmail import auth

    class FailedClient:
        async def __aenter__(self) -> "FailedClient":
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def post(self, url: str, **kwargs: object) -> None:
            request = httpx.Request("POST", url)
            raise httpx.ConnectTimeout("timeout", request=request)

    monkeypatch.setattr(auth.httpx, "AsyncClient", lambda **kwargs: FailedClient())
    assert await revoke_google_token("refresh-secret") is False
