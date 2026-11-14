import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.audit import AuditEvent
from backend.app.services.audit.audit_service import record_audit_event


@pytest.mark.asyncio
async def test_record_audit_event_direct(db_session: AsyncSession) -> None:
    event = await record_audit_event(
        db=db_session,
        action="account.oauth_authorized",
        target_type="account",
        target_id="test.user@example.com",
        result="success",
        actor="user",
        safe_metadata={"provider": "google"},
    )
    assert event is not None
    assert event.action == "account.oauth_authorized"
    assert event.target_id == "test.user@example.com"
    assert event.result == "success"

    # Query from database
    row = await db_session.scalar(select(AuditEvent).where(AuditEvent.id == event.id))
    assert row is not None
    assert row.safe_metadata["provider"] == "google"


@pytest.mark.asyncio
async def test_brain_status_auto_seeds_baseline_audits(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    # Ensure fresh state
    resp = await client.get("/api/v1/brain/status", headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()

    # Must contain seeded operational events so the Security & Access Log is immediately active
    audits = data.get("recent_audit_events", [])
    assert len(audits) >= 3
    actions = [a["action"] for a in audits]
    assert "system.startup" in actions
    assert "database.ready" in actions
    assert "security.shield_ready" in actions


@pytest.mark.asyncio
async def test_brain_execute_records_audit_trail(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    # Execute a diagnostic ping
    resp = await client.post(
        "/api/v1/brain/execute",
        headers=auth_headers,
        json={"command": "ping_db"},
    )
    assert resp.status_code == 200

    # Verify that the command was recorded to the security audit trail
    status_resp = await client.get("/api/v1/brain/status", headers=auth_headers)
    audits = status_resp.json().get("recent_audit_events", [])
    actions = [a["action"] for a in audits]
    assert "diagnostic.ping_db" in actions
