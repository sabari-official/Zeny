from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import NotFoundError
from backend.app.db.repositories.email_repository import EmailRepository
from backend.app.models.account import AppUser, GmailAccount, LocalProfile, OAuthCredential
from backend.app.models.email import Email, EmailAttachment, EmailRecipient, EmailThread
from backend.app.services.gmail.sync_service import fetch_and_ingest_messages


@pytest.mark.asyncio
async def test_email_list_route_requires_explicit_account_scope(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    response = await client.get("/api/v1/emails", headers=auth_headers)
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_email_repository_enforces_strict_account_isolation(
    db_session: AsyncSession,
) -> None:
    """
    Security release gate:
    Verify that Account A can NEVER see or retrieve Account B emails.
    """
    # 1. Setup user with two distinct Gmail accounts
    user = AppUser(email="multiaccount_user@example.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    account_a = GmailAccount(
        user_id=user.id,
        email_address="work@company.com",
        status="active",
    )
    account_b = GmailAccount(
        user_id=user.id,
        email_address="personal@gmail.com",
        status="active",
    )
    db_session.add_all([account_a, account_b])
    await db_session.commit()
    await db_session.refresh(account_a)
    await db_session.refresh(account_b)

    # 2. Add threads and messages to Account A
    thread_a = EmailThread(
        gmail_account_id=account_a.id,
        gmail_thread_id="thread_work_1",
        subject_normalized="Quarterly Review",
        last_message_at=datetime.now(UTC),
    )
    db_session.add(thread_a)
    await db_session.commit()
    await db_session.refresh(thread_a)

    email_a = Email(
        gmail_account_id=account_a.id,
        thread_id=thread_a.id,
        gmail_message_id="msg_work_101",
        internal_date=datetime.now(UTC),
        from_name="Boss",
        from_address="boss@company.com",
        subject="Quarterly Review",
        snippet="Please find report attached...",
        content_hash="hash_a_123",
    )
    db_session.add(email_a)

    # 3. Add threads and messages to Account B
    thread_b = EmailThread(
        gmail_account_id=account_b.id,
        gmail_thread_id="thread_personal_1",
        subject_normalized="Vacation Plans",
        last_message_at=datetime.now(UTC),
    )
    db_session.add(thread_b)
    await db_session.commit()
    await db_session.refresh(thread_b)

    email_b = Email(
        gmail_account_id=account_b.id,
        thread_id=thread_b.id,
        gmail_message_id="msg_personal_202",
        internal_date=datetime.now(UTC),
        from_name="Travel Agent",
        from_address="booking@travel.com",
        subject="Vacation Plans",
        snippet="Your flight itinerary is confirmed...",
        content_hash="hash_b_456",
    )
    db_session.add(email_b)
    await db_session.commit()
    await db_session.refresh(email_a)
    await db_session.refresh(email_b)

    # 4. Verify Account A list query returns only Account A emails
    repo = EmailRepository(db_session)
    account_a_emails = await repo.list_emails(account_a.id)
    assert len(account_a_emails) == 1
    assert account_a_emails[0].gmail_message_id == "msg_work_101"

    # 5. Verify Account B list query returns only Account B emails
    account_b_emails = await repo.list_emails(account_b.id)
    assert len(account_b_emails) == 1
    assert account_b_emails[0].gmail_message_id == "msg_personal_202"

    # 6. Cross-account access attempt MUST fail:
    # Attempting to fetch email B using account A's scope must raise NotFoundError
    with pytest.raises(NotFoundError):
        await repo.get_email_by_id(account_id=account_a.id, email_id=email_b.id)

    # Attempting to fetch thread B using account A's scope must raise NotFoundError
    with pytest.raises(NotFoundError):
        await repo.get_thread_by_id(account_id=account_a.id, thread_id=thread_b.id)


@pytest.mark.asyncio
async def test_email_list_route_returns_only_requested_account(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    user = AppUser(email="route_scope_user@example.com")
    db_session.add(user)
    await db_session.flush()
    account_a = GmailAccount(user_id=user.id, email_address="a@example.com", status="active")
    account_b = GmailAccount(user_id=user.id, email_address="b@example.com", status="active")
    db_session.add_all([account_a, account_b])
    await db_session.flush()
    thread_a = EmailThread(
        gmail_account_id=account_a.id,
        gmail_thread_id="thread_route_a",
        last_message_at=datetime.now(UTC),
    )
    thread_b = EmailThread(
        gmail_account_id=account_b.id,
        gmail_thread_id="thread_route_b",
        last_message_at=datetime.now(UTC),
    )
    db_session.add_all([thread_a, thread_b])
    await db_session.flush()
    db_session.add_all(
        [
            Email(
                gmail_account_id=account_a.id,
                thread_id=thread_a.id,
                gmail_message_id="message_route_a",
                internal_date=datetime.now(UTC),
                from_address="sender-a@example.com",
                subject="Quarterly 100% review",
                body_text="Private project phrase alpha",
                content_hash="route-hash-a",
            ),
            Email(
                gmail_account_id=account_b.id,
                thread_id=thread_b.id,
                gmail_message_id="message_route_b",
                internal_date=datetime.now(UTC),
                from_address="sender-b@example.com",
                content_hash="route-hash-b",
            ),
        ]
    )
    await db_session.commit()

    response = await client.get(f"/api/v1/emails?account_id={account_a.id}&limit=100", headers=auth_headers)
    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["gmail_account_id"] == str(account_a.id)

    body_search = await client.get(
        f"/api/v1/emails?account_id={account_a.id}&q=project%20phrase",
        headers=auth_headers,
    )
    assert body_search.status_code == 200
    assert len(body_search.json()) == 1

    literal_wildcard_search = await client.get(
        f"/api/v1/emails?account_id={account_a.id}&q=100%25",
        headers=auth_headers,
    )
    assert literal_wildcard_search.status_code == 200
    assert len(literal_wildcard_search.json()) == 1


@pytest.mark.asyncio
async def test_email_route_hides_account_owned_by_another_local_profile(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    user = AppUser(email="other_profile@example.com")
    other_profile = LocalProfile(display_name="Other profile")
    db_session.add_all([user, other_profile])
    await db_session.flush()
    foreign_account = GmailAccount(
        user_id=user.id,
        profile_id=other_profile.id,
        email_address="foreign@example.com",
        status="active",
    )
    db_session.add(foreign_account)
    await db_session.commit()

    response = await client.get(f"/api/v1/emails?account_id={foreign_account.id}", headers=auth_headers)
    assert response.status_code == 200
    assert response.json() == []
    assert foreign_account.profile_id != settings.local_profile_id


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("method", "route"),
    [
        ("patch", "toggle-star"),
        ("patch", "toggle-read"),
        ("post", "archive"),
        ("post", "trash"),
        ("get", "summary"),
    ],
)
async def test_email_actions_reject_accounts_from_another_local_profile(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
    method: str,
    route: str,
) -> None:
    user = AppUser(email=f"foreign_action_{route}@example.com")
    profile = LocalProfile(display_name="Foreign action profile")
    db_session.add_all([user, profile])
    await db_session.flush()
    account = GmailAccount(
        user_id=user.id,
        profile_id=profile.id,
        email_address=f"{route}@foreign.example",
        status="active",
    )
    db_session.add(account)
    await db_session.flush()
    thread = EmailThread(
        gmail_account_id=account.id,
        gmail_thread_id=f"thread-{route}",
        last_message_at=datetime.now(UTC),
    )
    db_session.add(thread)
    await db_session.flush()
    email = Email(
        gmail_account_id=account.id,
        thread_id=thread.id,
        gmail_message_id=f"message-{route}",
        internal_date=datetime.now(UTC),
        from_address="sender@foreign.example",
        subject="Foreign profile message",
        content_hash=f"hash-{route}",
    )
    db_session.add(email)
    await db_session.commit()

    response = await client.request(
        method,
        f"/api/v1/emails/{email.id}/{route}?account_id={account.id}",
        headers=auth_headers,
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_star_action_does_not_report_success_when_gmail_rejects_change(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = AppUser(email="gmail_rejection@example.test")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(
        user_id=user.id,
        profile_id=settings.local_profile_id,
        email_address="gmail_rejection@example.test",
        status="active",
    )
    db_session.add(account)
    await db_session.flush()
    thread = EmailThread(gmail_account_id=account.id, gmail_thread_id="rejection-thread")
    db_session.add(thread)
    await db_session.flush()
    email = Email(
        gmail_account_id=account.id,
        thread_id=thread.id,
        gmail_message_id="rejection-message",
        internal_date=datetime.now(UTC),
        from_address="sender@example.test",
        subject="Remote mutation rejection",
        content_hash="gmail-rejection-hash",
        is_starred=False,
        provider_labels=["INBOX"],
    )
    db_session.add(email)
    await db_session.commit()

    async def reject_remote_change(**kwargs: object) -> bool:
        return False

    monkeypatch.setattr("backend.app.api.v1.emails.modify_remote_gmail_labels", reject_remote_change)
    response = await client.patch(
        f"/api/v1/emails/{email.id}/toggle-star?account_id={account.id}",
        headers=auth_headers,
    )

    await db_session.refresh(email)
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "GMAIL_MODIFY_FAILED"
    assert email.is_starred is False
    assert email.provider_labels == ["INBOX"]


@pytest.mark.asyncio
async def test_sync_service_rejects_account_from_another_profile(
    db_session: AsyncSession,
) -> None:
    user = AppUser(email="foreign_sync_profile@example.com")
    other_profile = LocalProfile(display_name="Foreign sync profile")
    db_session.add_all([user, other_profile])
    await db_session.flush()
    foreign_account = GmailAccount(
        user_id=user.id,
        profile_id=other_profile.id,
        email_address="foreign-sync@example.com",
        status="active",
    )
    db_session.add(foreign_account)
    await db_session.commit()

    with pytest.raises(NotFoundError):
        await fetch_and_ingest_messages(db_session, foreign_account.id)


@pytest.mark.asyncio
@pytest.mark.parametrize("provider_revoked", [True, False])
async def test_disconnect_clears_local_token_and_reports_revocation(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
    provider_revoked: bool,
) -> None:
    from backend.app.api.v1 import accounts as accounts_api

    user = AppUser(email=f"disconnect-{provider_revoked}@example.test")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(
        user_id=user.id,
        email_address=f"disconnect-{provider_revoked}@gmail.test",
        status="active",
    )
    db_session.add(account)
    await db_session.flush()
    db_session.add(
        OAuthCredential(
            gmail_account_id=account.id,
            encrypted_refresh_token="encrypted-refresh",
            encrypted_access_token="encrypted-access",
        )
    )
    await db_session.commit()

    revoked_tokens: list[str] = []

    def decrypt_for_test(value: str) -> str:
        return f"plain-{value}"

    async def revoke_for_test(token: str) -> bool:
        revoked_tokens.append(token)
        return provider_revoked

    monkeypatch.setattr(accounts_api, "decrypt_secret", decrypt_for_test)
    monkeypatch.setattr(accounts_api, "revoke_google_token", revoke_for_test)
    response = await client.post(f"/api/v1/accounts/{account.id}/disconnect", headers=auth_headers)

    assert response.status_code == 200
    assert response.json()["provider_revocation"] == ("revoked" if provider_revoked else "not_confirmed")
    assert revoked_tokens == ["plain-encrypted-refresh"]
    await db_session.refresh(account)
    assert account.status == "disconnected"
    remaining_credential = await db_session.scalar(
        select(OAuthCredential).where(OAuthCredential.gmail_account_id == account.id)
    )
    assert remaining_credential is None


@pytest.mark.asyncio
async def test_get_thread_route_with_recipients_and_attachments(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    user = AppUser(email="thread_test_user@example.com")
    db_session.add(user)
    await db_session.flush()

    account = GmailAccount(
        user_id=user.id,
        email_address="thread_test@example.com",
        status="active",
        profile_id=settings.local_profile_id,
    )
    db_session.add(account)
    await db_session.flush()

    thread = EmailThread(
        gmail_account_id=account.id,
        gmail_thread_id="th_12345",
        subject_normalized="Team Sync",
        last_message_at=datetime.now(UTC),
    )
    db_session.add(thread)
    await db_session.flush()

    email = Email(
        gmail_account_id=account.id,
        thread_id=thread.id,
        gmail_message_id="msg_th_01",
        internal_date=datetime.now(UTC),
        from_name="Alice",
        from_address="alice@example.com",
        subject="Team Sync",
        snippet="Sync notes attached...",
        content_hash="th_hash_01",
    )
    db_session.add(email)
    await db_session.flush()

    rec = EmailRecipient(
        email_id=email.id,
        recipient_type="to",
        display_name="Bob",
        email_address="bob@example.com",
    )
    att = EmailAttachment(
        email_id=email.id,
        gmail_attachment_id="att_th_01",
        filename="notes.pdf",
        mime_type="application/pdf",
        size_bytes=1024,
    )
    db_session.add_all([rec, att])
    await db_session.commit()

    # Query via thread UUID
    res = await client.get(
        f"/api/v1/threads/{thread.id}?account_id={account.id}",
        headers=auth_headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["id"] == str(thread.id)
    assert len(data["messages"]) == 1
    assert data["messages"][0]["recipients"][0]["name"] == "Bob"
    assert data["messages"][0]["recipients"][0]["address"] == "bob@example.com"
    assert data["messages"][0]["attachments"][0]["filename"] == "notes.pdf"

    # Query via Gmail thread string ID
    res2 = await client.get(
        f"/api/v1/threads/th_12345?account_id={account.id}",
        headers=auth_headers,
    )
    assert res2.status_code == 200
    assert res2.json()["id"] == str(thread.id)
