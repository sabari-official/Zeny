import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_protected_route_rejects_missing_token(client: AsyncClient) -> None:
    """Non-exempt routes must reject requests missing X-Session-Token."""
    response = await client.get("/api/v1/system/status")
    assert response.status_code == 401
    payload = response.json()
    assert "error" in payload
    assert payload["error"]["code"] == "UNAUTHORIZED"
    assert "request_id" in payload["error"]


@pytest.mark.asyncio
async def test_protected_route_rejects_invalid_token(client: AsyncClient) -> None:
    """Non-exempt routes must reject requests with invalid token."""
    response = await client.get(
        "/api/v1/system/status",
        headers={"X-Session-Token": "invalid-secret-token"},
    )
    assert response.status_code == 401
    payload = response.json()
    assert payload["error"]["code"] == "UNAUTHORIZED"


@pytest.mark.asyncio
async def test_protected_route_accepts_valid_token(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Requests with valid session token succeed."""
    response = await client.get("/api/v1/system/status", headers=auth_headers)
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_unauthorized_cross_origin_is_forbidden(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Cross-origin requests from untrusted origins are blocked."""
    response = await client.get(
        "/api/v1/system/status",
        headers={**auth_headers, "Origin": "http://malicious-website.com"},
    )
    assert response.status_code == 403
    payload = response.json()
    assert payload["error"]["code"] == "FORBIDDEN"


@pytest.mark.asyncio
async def test_lookalike_loopback_origin_is_forbidden(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    response = await client.get(
        "/api/v1/system/status",
        headers={**auth_headers, "Origin": "http://localhost.attacker.example"},
    )
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_spa_bootstrap_does_not_expose_the_session_token(client: AsyncClient) -> None:
    from backend.app.core.config import settings

    response = await client.get("/")
    assert response.status_code == 200
    assert "app-session-token" not in response.text
    assert settings.local_api_session_secret not in response.text
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.asyncio
async def test_health_startup_challenge_returns_secret_proof(client: AsyncClient) -> None:
    import hashlib
    import hmac

    from backend.app.core.config import settings

    challenge = "a1" * 32
    response = await client.get("/api/v1/health", headers={"X-Startup-Challenge": challenge})
    expected = hmac.new(
        settings.local_api_session_secret.encode(),
        challenge.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    assert response.status_code == 200
    assert response.headers["X-Startup-Proof"] == expected


@pytest.mark.asyncio
async def test_health_rejects_malformed_startup_challenge(client: AsyncClient) -> None:
    response = await client.get("/api/v1/health", headers={"X-Startup-Challenge": "invalid"})
    assert response.status_code == 200
    assert "X-Startup-Proof" not in response.headers
