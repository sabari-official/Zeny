import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {
        "X-Session-Token": settings.local_api_session_secret,
    }


@pytest.mark.asyncio
async def test_brain_status_returns_telemetry_and_records(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    """Verify Brain status returns real system metrics and counts."""
    res = await client.get("/api/v1/brain/status", headers=auth_headers)
    assert res.status_code == 200
    data = res.json()

    assert data["app_version"] == "0.1.0"
    assert data["privacy_mode"] == "local_only"
    assert data["database_connected"] is True
    assert "telemetry" in data
    assert "cpu_percent" in data["telemetry"]
    assert "memory_used_mb" in data["telemetry"]
    assert "database_stats" in data
    assert "recent_jobs" in data
    assert "recent_audit_events" in data


@pytest.mark.asyncio
async def test_brain_execute_commands(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Verify administrator controller actions execute safely."""
    # Ping DB
    res_db = await client.post(
        "/api/v1/brain/execute",
        json={"command": "ping_db"},
        headers=auth_headers,
    )
    assert res_db.status_code == 200
    assert res_db.json()["status"] == "ok"

    # Reset Stale Jobs
    res_jobs = await client.post(
        "/api/v1/brain/execute",
        json={"command": "reset_stale_jobs"},
        headers=auth_headers,
    )
    assert res_jobs.status_code == 200
    assert res_jobs.json()["status"] == "ok"
