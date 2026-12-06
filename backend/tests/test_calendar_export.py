import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.account import GmailAccount
from backend.app.models.email import Email
from backend.app.models.tasks import ActionItem


@pytest.mark.asyncio
async def test_get_email_calendar_event_success(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    # 1. Create account
    user_id = uuid.uuid4()
    account_id = uuid.uuid4()
    account = GmailAccount(
        id=account_id,
        user_id=user_id,
        profile_id=settings.local_profile_id,
        email_address="calendar.user@example.com",
        status="active",
    )
    db_session.add(account)

    # 2. Create email
    email_id = uuid.uuid4()
    email = Email(
        id=email_id,
        gmail_account_id=account_id,
        thread_id=uuid.uuid4(),
        gmail_message_id="msg_cal_001",
        subject="Project Quarterly Review Sync",
        snippet="Please join us for the quarterly roadmap review meeting.",
        from_address="manager@example.com",
        internal_date=datetime.now(UTC),
        content_hash="hash_001",
    )
    db_session.add(email)

    # 3. Create linked action item with due date
    due_date = datetime.now(UTC) + timedelta(days=2)
    task = ActionItem(
        id=uuid.uuid4(),
        user_id=user_id,
        gmail_account_id=account_id,
        source_email_id=email_id,
        title="Prepare presentation slide deck",
        due_at=due_date,
        status="suggested",
    )
    db_session.add(task)
    await db_session.commit()

    # 4. Request calendar event
    resp = await client.get(
        f"/api/v1/accounts/{account_id}/emails/{email_id}/calendar-event",
        headers=auth_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "Follow-up: Project Quarterly Review Sync" in data["title"]
    assert "calendar.google.com/calendar/render" in data["google_calendar_url"]
    assert data["ics_download_url"] == f"/api/v1/accounts/{account_id}/emails/{email_id}/calendar-event/ics"

    # 5. Request .ics download
    ics_resp = await client.get(
        f"/api/v1/accounts/{account_id}/emails/{email_id}/calendar-event/ics",
        headers=auth_headers,
    )
    assert ics_resp.status_code == 200
    assert ics_resp.headers["content-type"].startswith("text/calendar")
    assert "BEGIN:VCALENDAR" in ics_resp.text
    assert "BEGIN:VEVENT" in ics_resp.text
    assert f"UID:{email_id}@zeny.local" in ics_resp.text
    assert "SUMMARY:Project Quarterly Review Sync" in ics_resp.text
    assert "END:VCALENDAR" in ics_resp.text
