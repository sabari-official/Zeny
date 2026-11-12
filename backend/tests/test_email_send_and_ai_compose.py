from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.account import AppUser, GmailAccount, LocalProfile
from backend.app.models.email import Email, EmailThread
from backend.app.services.gmail.outbound import AIDraftAssistant


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {
        "X-Session-Token": settings.local_api_session_secret,
    }


@pytest.mark.asyncio
async def test_ai_draft_assistant_generates_structure(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify AI drafting service returns subject and body."""
    from backend.app.services.ai.ollama_adapter import OllamaService

    async def _mock_generate_chat(*args: object, **kwargs: object) -> str:
        return "Subject: Q4 Financial Report\n\nDear team, please find attached the Q4 report."

    monkeypatch.setattr(OllamaService, "generate_chat", _mock_generate_chat)

    draft = await AIDraftAssistant.generate_draft_response(
        prompt="Ask for the financial report politely",
        tone="professional",
    )
    assert "suggested_subject" in draft
    assert "suggested_body" in draft
    assert draft["suggested_subject"] == "Q4 Financial Report"
    assert "Dear team" in draft["suggested_body"]


@pytest.mark.asyncio
async def test_send_email_endpoint_requires_explicit_confirmation(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Unconfirmed sends must always be rejected."""
    response = await client.post(
        "/api/v1/compose/send",
        json={
            "account_id": "00000000-0000-0000-0000-000000000001",
            "to": "partner@example.com",
            "subject": "Hello",
            "body": "Message content",
            "confirmed": False,
        },
        headers=auth_headers,
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "POLICY_VIOLATION"


@pytest.mark.asyncio
async def test_send_email_rejects_missing_account(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Confirmed send with missing account raises not found."""
    response = await client.post(
        "/api/v1/compose/send",
        json={
            "account_id": "00000000-0000-0000-0000-000000000001",
            "to": "partner@example.com",
            "subject": "Hello",
            "body": "Message content",
            "confirmed": True,
        },
        headers=auth_headers,
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_ai_draft_rejects_email_from_another_account(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = AppUser(email="compose-scope@example.test")
    db_session.add(user)
    await db_session.flush()
    other_profile = LocalProfile(display_name="Other compose profile")
    db_session.add(other_profile)
    await db_session.flush()
    account_a = GmailAccount(user_id=user.id, email_address="a@example.test", status="active")
    account_b = GmailAccount(
        user_id=user.id,
        profile_id=other_profile.id,
        email_address="b@example.test",
        status="active",
    )
    db_session.add_all([account_a, account_b])
    await db_session.flush()
    thread = EmailThread(gmail_account_id=account_b.id, gmail_thread_id="thread-b")
    db_session.add(thread)
    await db_session.flush()
    message = Email(
        gmail_account_id=account_b.id,
        thread_id=thread.id,
        gmail_message_id="message-b",
        internal_date=datetime.now(UTC),
        from_address="sender@example.test",
        subject="Private context",
        body_text="Account B content",
        content_hash="f" * 64,
    )
    db_session.add(message)
    await db_session.commit()

    called = False

    async def should_not_draft(**kwargs: object) -> dict[str, str]:
        nonlocal called
        called = True
        return {"suggested_subject": "x", "suggested_body": "x", "tone": "professional"}

    monkeypatch.setattr(AIDraftAssistant, "generate_draft_response", should_not_draft)
    response = await client.post(
        "/api/v1/compose/ai-draft",
        headers=auth_headers,
        json={
            "intent_prompt": "Reply to this message",
            "account_id": str(account_a.id),
            "context_email_id": str(message.id),
        },
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"
    assert called is False


@pytest.mark.asyncio
async def test_ai_draft_routes_to_gemini_when_cloud_allowed(
    client: AsyncClient,
    auth_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verifies that requesting cloud drafting selects gemini-2.5-flash when cloud_allowed."""
    orig_mode = settings.ai_privacy_mode
    settings.ai_privacy_mode = "cloud_allowed"
    captured_model = None

    try:
        async def mock_draft(**kwargs: object) -> dict[str, str]:
            nonlocal captured_model
            captured_model = kwargs.get("model")
            return {
                "suggested_subject": "Meeting Follow-up",
                "suggested_body": "Thank you for the productive meeting today.",
                "tone": "formal",
            }

        monkeypatch.setattr(AIDraftAssistant, "generate_draft_response", mock_draft)

        res = await client.post(
            "/api/v1/compose/ai-draft",
            headers=auth_headers,
            json={
                "intent_prompt": "Send a formal thank you for the meeting",
                "tone": "formal",
                "privacy_mode": "cloud_allowed",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["model_identifier"] == "gemini-2.5-flash"
        assert captured_model == "gemini-2.5-flash"
    finally:
        settings.ai_privacy_mode = orig_mode


@pytest.mark.asyncio
async def test_ai_draft_blocks_cloud_when_local_only(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Verifies fail-closed behavior when client requests cloud drafting under local_only mode."""
    orig_mode = settings.ai_privacy_mode
    settings.ai_privacy_mode = "local_only"

    try:
        res = await client.post(
            "/api/v1/compose/ai-draft",
            headers=auth_headers,
            json={
                "intent_prompt": "Send an update",
                "privacy_mode": "cloud_allowed",
            },
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "POLICY_VIOLATION"
        assert "local_only" in res.json()["error"]["message"]
    finally:
        settings.ai_privacy_mode = orig_mode
