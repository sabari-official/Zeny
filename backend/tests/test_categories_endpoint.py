import uuid
from datetime import UTC, datetime

import pytest

from backend.app.core.config import settings
from backend.app.models.account import GmailAccount
from backend.app.models.email import Email, EmailThread


@pytest.mark.asyncio
async def test_categories_endpoint(client, db_session, auth_headers):
    account_id = uuid.uuid4()
    account = GmailAccount(
        id=account_id,
        profile_id=settings.local_profile_id,
        user_id=uuid.uuid4(),
        email_address="test@example.com",
        status="active",
    )
    db_session.add(account)

    thread = EmailThread(
        id=uuid.uuid4(),
        gmail_account_id=account_id,
        gmail_thread_id="t1",
    )
    db_session.add(thread)

    e1 = Email(
        id=uuid.uuid4(),
        gmail_account_id=account_id,
        thread_id=thread.id,
        gmail_message_id="m1",
        internal_date=datetime.now(UTC),
        from_address="boss@company.com",
        subject="Urgent Offer Letter",
        content_hash="h1",
        is_unread=True,
        is_urgent=True,
        ai_category="career_and_professional",
    )
    e2 = Email(
        id=uuid.uuid4(),
        gmail_account_id=account_id,
        thread_id=thread.id,
        gmail_message_id="m2",
        internal_date=datetime.now(UTC),
        from_address="bank@bank.com",
        subject="Monthly Statement",
        content_hash="h2",
        is_unread=False,
        is_urgent=False,
        ai_category="finance_and_billing",
    )
    db_session.add_all([e1, e2])
    await db_session.commit()

    res = await client.get("/api/v1/emails/categories", headers=auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 2
    categories = {c["category"]: c for c in data}
    assert "career_and_professional" in categories
    assert categories["career_and_professional"]["label"] == "Jobs & Placements"
    assert categories["career_and_professional"]["emoji"] == "🎓"
    assert categories["career_and_professional"]["unread_count"] == 1
    assert categories["career_and_professional"]["urgent_count"] == 1

    assert "finance_and_billing" in categories
    assert categories["finance_and_billing"]["label"] == "Banking & Bills"
    assert categories["finance_and_billing"]["emoji"] == "💳"
    assert categories["finance_and_billing"]["unread_count"] == 0


@pytest.mark.asyncio
async def test_email_list_filters_by_canonical_category_and_subcategory(client, db_session, auth_headers):
    account_id = uuid.uuid4()
    account = GmailAccount(
        id=account_id,
        profile_id=settings.local_profile_id,
        user_id=uuid.uuid4(),
        email_address="filter@example.com",
        status="active",
    )
    db_session.add(account)

    thread = EmailThread(
        id=uuid.uuid4(),
        gmail_account_id=account_id,
        gmail_thread_id="t-filter",
    )
    db_session.add(thread)

    e1 = Email(
        id=uuid.uuid4(),
        gmail_account_id=account_id,
        thread_id=thread.id,
        gmail_message_id="m-cv",
        internal_date=datetime(2026, 11, 16, 9, 15, tzinfo=UTC),
        from_address="tcs@example.com",
        subject="Deadline extended for TCS CodeVita 14",
        content_hash="h-cv",
        is_unread=False,
        is_urgent=False,
        ai_category="career_and_professional",
        ai_subcategory="code_vita",
    )
    e2 = Email(
        id=uuid.uuid4(),
        gmail_account_id=account_id,
        thread_id=thread.id,
        gmail_message_id="m-course",
        internal_date=datetime(2026, 11, 17, 9, 15, tzinfo=UTC),
        from_address="edu@example.com",
        subject="AI Skilling Course Invite",
        content_hash="h-course",
        is_unread=True,
        is_urgent=False,
        ai_category="education_and_academics",
        ai_subcategory="AI Skilling Course",
    )
    db_session.add_all([e1, e2])
    await db_session.commit()

    unified_res = await client.get(
        "/api/v1/emails/unified?category=career_and_professional&subcategory=code_vita",
        headers=auth_headers,
    )
    assert unified_res.status_code == 200
    unified_data = unified_res.json()
    assert [item["subject"] for item in unified_data] == ["Deadline extended for TCS CodeVita 14"]

    scoped_res = await client.get(
        f"/api/v1/emails?account_id={account_id}&category=education_and_academics&subcategory=ai_skilling_course",
        headers=auth_headers,
    )
    assert scoped_res.status_code == 200
    scoped_data = scoped_res.json()
    assert len(scoped_data) == 1
    assert scoped_data[0]["subject"] == "AI Skilling Course Invite"
    assert scoped_data[0]["ai_subcategory"] == "ai_skilling_course"
