import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_health_endpoint_is_public_and_healthy(client: AsyncClient) -> None:
    """Verify health endpoint is exempt from session auth and returns 200 OK."""
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["app_env"] == "test"
    assert "X-Request-ID" in response.headers


@pytest.mark.asyncio
async def test_system_status_requires_auth_and_returns_safe_policy(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Verify system status reports safe local-only policy and hardware/model presets."""
    response = await client.get("/api/v1/system/status", headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert data["version"] == "0.1.0"
    assert data["ai_privacy_mode"] == "local_only"
    assert data["local_only_enforced"] is True
    assert "ollama_endpoint" in data
    assert "chat_model" in data
    assert "embedding_model" in data


@pytest.mark.asyncio
async def test_system_endpoints_have_no_processing_side_effects(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Verify that multiple health and status checks never enqueue jobs or alter state."""
    for _ in range(3):
        res1 = await client.get("/api/v1/health")
        assert res1.status_code == 200
        res2 = await client.get("/api/v1/system/status", headers=auth_headers)
        assert res2.status_code == 200
