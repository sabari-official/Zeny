import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_error_schema_conformance(client: AsyncClient) -> None:
    """Verify that error responses strictly match the error schema structure."""
    response = await client.get("/api/v1/non_existent_route")
    assert response.status_code == 401  # Caught by session auth first

    payload = response.json()
    assert "error" in payload
    error = payload["error"]

    assert isinstance(error["code"], str)
    assert isinstance(error["message"], str)
    assert isinstance(error["request_id"], str)
    assert isinstance(error["details"], list)


@pytest.mark.asyncio
async def test_404_error_when_authenticated(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Authenticated requests to non-existent route yield standard 404 or NOT_FOUND."""
    response = await client.get("/api/v1/does_not_exist", headers=auth_headers)
    assert response.status_code == 404
    payload = response.json()
    assert "error" in payload
    assert payload["error"]["code"] == "NOT_FOUND"


@pytest.mark.asyncio
async def test_error_does_not_leak_stack_traces(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Verify that error response messages remain safe and clean."""
    response = await client.get("/api/v1/system/status", headers={"X-Session-Token": "bad"})
    text = response.text
    assert "Traceback" not in text
    assert 'File "' not in text
