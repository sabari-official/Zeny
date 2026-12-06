from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.account import AppUser, GmailAccount, LocalProfile, OAuthCredential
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
    """A caller-controlled boolean cannot authorize a send."""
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
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_ARGUMENT"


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
            "approval_id": "00000000-0000-0000-0000-000000000002",
        },
        headers=auth_headers,
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_send_requires_exact_one_time_approval(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = AppUser(email="approved_sender@example.test")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(
        user_id=user.id,
        profile_id=settings.local_profile_id,
        email_address="approved_sender@example.test",
        status="active",
        granted_scopes=["https://www.googleapis.com/auth/gmail.send"],
    )
    db_session.add(account)
    await db_session.flush()
    db_session.add(OAuthCredential(gmail_account_id=account.id, encrypted_refresh_token="encrypted-token"))
    await db_session.commit()

    sent_messages: list[dict[str, object]] = []

    async def mock_send(**kwargs: object) -> str:
        sent_messages.append(kwargs)
        return "gmail-message-id"

    monkeypatch.setattr("backend.app.api.v1.compose.send_live_gmail_message", mock_send)
    message = {
        "account_id": str(account.id),
        "to": "Client <CLIENT@example.test>",
        "subject": "  Project update  ",
        "body": "Exact approved body",
    }
    staged = await client.post("/api/v1/compose/send/approval", headers=auth_headers, json=message)
    assert staged.status_code == 201
    approval_id = staged.json()["id"]

    tampered_confirmation = {**message, "body": "Changed after review"}
    tampered = await client.post(
        f"/api/v1/compose/send/approval/{approval_id}/confirm",
        headers=auth_headers,
        json=tampered_confirmation,
    )
    assert tampered.status_code == 400
    assert tampered.json()["error"]["code"] == "PAYLOAD_HASH_MISMATCH"

    confirmed = await client.post(
        f"/api/v1/compose/send/approval/{approval_id}/confirm",
        headers=auth_headers,
        json=message,
    )
    assert confirmed.status_code == 200

    tampered_send = await client.post(
        "/api/v1/compose/send",
        headers=auth_headers,
        json={**message, "approval_id": approval_id, "subject": "Different subject"},
    )
    assert tampered_send.status_code == 400
    assert tampered_send.json()["error"]["code"] == "PAYLOAD_HASH_MISMATCH"
    assert sent_messages == []

    sent = await client.post(
        "/api/v1/compose/send",
        headers=auth_headers,
        json={**message, "approval_id": approval_id},
    )
    assert sent.status_code == 200
    assert sent.json()["gmail_message_id"] == "gmail-message-id"
    assert len(sent_messages) == 1
    assert sent_messages[0]["to"] == "Client <client@example.test>"

    replay = await client.post(
        "/api/v1/compose/send",
        headers=auth_headers,
        json={**message, "approval_id": approval_id},
    )
    assert replay.status_code == 409
    assert len(sent_messages) == 1


@pytest.mark.asyncio
async def test_ai_draft_provider_failure_is_visible(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend.app.core.errors import AppError
    from backend.app.services.ai.model_router import ModelRouter

    async def fail_generation(**kwargs: object) -> str:
        raise TimeoutError("provider details must not reach the user")

    monkeypatch.setattr(ModelRouter, "route_chat_query", fail_generation)
    with pytest.raises(AppError) as exc_info:
        await AIDraftAssistant.generate_draft_response("Write a reply")

    assert exc_info.value.code == "AI_DRAFT_FAILED"
    assert exc_info.value.status_code == 503
    assert "provider details" not in exc_info.value.message


@pytest.mark.asyncio
async def test_ai_draft_rejects_malformed_model_output(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.app.core.errors import AppError
    from backend.app.services.ai.model_router import ModelRouter

    async def malformed_output(**kwargs: object) -> str:
        return "Subject:"

    monkeypatch.setattr(ModelRouter, "route_chat_query", malformed_output)
    with pytest.raises(AppError) as exc_info:
        await AIDraftAssistant.generate_draft_response("Write a reply")

    assert exc_info.value.code == "AI_DRAFT_INVALID_RESPONSE"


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
        assert "local-only" in res.json()["error"]["message"]
    finally:
        settings.ai_privacy_mode = orig_mode
