from datetime import UTC, datetime

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.models.account import AppUser, GmailAccount
from backend.app.models.email import Email
from backend.app.services.sync.ingestion import ingest_email_record


@pytest.mark.asyncio
async def test_reingestion_refreshes_message_and_child_metadata(
    db_session: AsyncSession,
) -> None:
    user = AppUser(email="ingestion-owner@example.test")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(user_id=user.id, email_address=user.email, status="active")
    db_session.add(account)
    await db_session.flush()

    base = {
        "session": db_session,
        "account_id": account.id,
        "gmail_message_id": "gmail-message-1",
        "gmail_thread_id": "gmail-thread-1",
        "internal_date": datetime(2026, 11, 1, tzinfo=UTC),
        "from_name": "Sender",
        "from_address": "sender@example.test",
        "subject": "Original subject",
        "snippet": "Original snippet",
        "body_text": "Original body",
        "body_html_sanitized": "<p>Original body</p>",
        "provider_labels": ["INBOX", "UNREAD"],
        "recipients": [{"type": "to", "name": "First", "address": "first@example.test"}],
        "attachments": [
            {
                "gmail_attachment_id": "attachment-1",
                "filename": "old.txt",
                "mime_type": "text/plain",
                "size_bytes": 10,
            }
        ],
    }
    await ingest_email_record(**base)
    await db_session.commit()

    updated = {
        **base,
        "subject": "Updated subject",
        "snippet": "Updated snippet",
        "body_text": "Updated body",
        "body_html_sanitized": "<p>Updated body</p>",
        "provider_labels": ["INBOX", "STARRED"],
        "recipients": [{"type": "cc", "name": "Second", "address": "second@example.test"}],
        "attachments": [
            {
                "gmail_attachment_id": "attachment-2",
                "filename": "new.txt",
                "mime_type": "text/plain",
                "size_bytes": 20,
            }
        ],
    }
    await ingest_email_record(**updated)
    await db_session.commit()

    result = await db_session.execute(
        select(Email)
        .options(selectinload(Email.recipients), selectinload(Email.attachments))
        .where(Email.gmail_account_id == account.id, Email.gmail_message_id == "gmail-message-1")
    )
    message = result.scalar_one()
    assert message.subject == "Updated subject"
    assert message.snippet == "Updated snippet"
    assert message.body_text == "Updated body"
    assert message.provider_labels == ["INBOX", "STARRED"]
    assert message.is_unread is False
    assert message.is_starred is True
    assert [(r.recipient_type, r.email_address) for r in message.recipients] == [("cc", "second@example.test")]
    assert [(a.gmail_attachment_id, a.filename, a.size_bytes) for a in message.attachments] == [
        ("attachment-2", "new.txt", 20)
    ]
