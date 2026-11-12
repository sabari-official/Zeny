from datetime import UTC, datetime, timedelta

import pytest
from google.oauth2.credentials import Credentials
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.errors import AppError
from backend.app.models.account import (
    AppUser,
    GmailAccount,
    OAuthCredential,
    SyncCheckpoint,
)
from backend.app.models.jobs import ProcessingJob
from backend.app.services.gmail import sync_service


def test_token_expiry_conversion_matches_google_auth_utc_convention() -> None:
    expired_at = datetime.now(UTC) - timedelta(minutes=2)
    google_expiry = sync_service._google_token_expiry(expired_at)
    assert google_expiry is not None
    assert google_expiry.tzinfo is None
    credentials = Credentials(
        token="expired-access",
        refresh_token="refresh",
        token_uri="https://oauth2.googleapis.com/token",
        client_id="client-id",
        client_secret="client-secret",
        expiry=google_expiry,
    )
    assert credentials.expired is True


class EmptyGmailService:
    def users(self) -> "EmptyGmailService":
        return self

    def messages(self) -> "EmptyGmailService":
        return self

    def list(self, **_: object) -> "EmptyGmailService":
        return self

    def execute(self) -> dict[str, object]:
        return {}


@pytest.mark.asyncio
@pytest.mark.parametrize("stored_expiry", [None, datetime.now(UTC) - timedelta(minutes=1)])
async def test_sync_refreshes_missing_or_expired_token_and_persists_rotation(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
    stored_expiry: datetime | None,
) -> None:
    user = AppUser(email=f"refresh-{stored_expiry is None}@example.test")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(user_id=user.id, email_address="refresh@gmail.test", status="active")
    db_session.add(account)
    await db_session.flush()
    credential = OAuthCredential(
        gmail_account_id=account.id,
        encrypted_refresh_token="enc-refresh",
        encrypted_access_token="enc-old-access",
        access_token_expires_at=stored_expiry,
    )
    db_session.add(credential)
    await db_session.commit()

    refreshed: list[bool] = []

    class FakeCredentials:
        def __init__(self, **kwargs: object) -> None:
            self.token = kwargs["token"]
            self.refresh_token = kwargs["refresh_token"]
            self.expiry = kwargs["expiry"]

        @property
        def expired(self) -> bool:
            if self.expiry is None:
                return False
            expiry = self.expiry
            if expiry.tzinfo is None:
                expiry = expiry.replace(tzinfo=UTC)
            return expiry <= datetime.now(UTC)

        def refresh(self, request: object) -> None:
            refreshed.append(True)
            self.token = "fresh-access"
            self.expiry = datetime.now(UTC) + timedelta(hours=1)

    monkeypatch.setattr(sync_service, "Credentials", FakeCredentials)
    monkeypatch.setattr(sync_service, "_load_client_credentials", lambda: ("id", "secret"))
    monkeypatch.setattr(sync_service, "decrypt_secret", lambda value: value.replace("enc-", ""))
    monkeypatch.setattr(sync_service, "encrypt_secret", lambda value: f"enc-{value}")
    monkeypatch.setattr(sync_service, "build", lambda *args, **kwargs: EmptyGmailService())

    count = await sync_service.fetch_and_ingest_messages(db_session, account.id)

    assert count == 0
    assert refreshed == [True]
    await db_session.refresh(credential)
    assert credential.encrypted_access_token == "enc-fresh-access"
    assert credential.access_token_expires_at is not None
    persisted_expiry = credential.access_token_expires_at
    if persisted_expiry.tzinfo is None:
        persisted_expiry = persisted_expiry.replace(tzinfo=UTC)
    assert persisted_expiry > datetime.now(UTC)


@pytest.mark.asyncio
async def test_sync_reports_refresh_failure_without_calling_gmail(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = AppUser(email="refresh-failed@example.test")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(user_id=user.id, email_address="refresh-failed@gmail.test")
    db_session.add(account)
    await db_session.flush()
    db_session.add(
        OAuthCredential(
            gmail_account_id=account.id,
            encrypted_refresh_token="enc-refresh",
            access_token_expires_at=None,
        )
    )
    await db_session.commit()

    class FailedCredentials:
        def __init__(self, **_: object) -> None:
            self.expiry = None
            self.expired = True

        def refresh(self, request: object) -> None:
            raise RuntimeError("private provider detail")

    def should_not_build(*_: object, **__: object) -> EmptyGmailService:
        raise AssertionError("Gmail client creation must wait until token refresh succeeds")

    monkeypatch.setattr(sync_service, "Credentials", FailedCredentials)
    monkeypatch.setattr(sync_service, "_load_client_credentials", lambda: ("id", "secret"))
    monkeypatch.setattr(sync_service, "decrypt_secret", lambda value: "refresh")
    monkeypatch.setattr(sync_service, "build", should_not_build)

    with pytest.raises(AppError) as exc_info:
        await sync_service.fetch_and_ingest_messages(db_session, account.id)

    assert exc_info.value.code == "GMAIL_AUTH_REFRESH_FAILED"
    assert "private provider detail" not in exc_info.value.message


@pytest.mark.asyncio
async def test_sync_updates_checkpoint_and_paginated_job_scope(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = AppUser(email="checkpoint-test@example.test")
    db_session.add(user)
    await db_session.flush()

    account = GmailAccount(
        user_id=user.id,
        email_address="checkpoint-test@gmail.test",
        status="active",
    )
    db_session.add(account)
    await db_session.flush()

    credential = OAuthCredential(
        gmail_account_id=account.id,
        encrypted_refresh_token="enc-refresh-checkpoint",
        encrypted_access_token="enc-valid-access",
        access_token_expires_at=datetime.now(UTC) + timedelta(hours=2),
    )
    db_session.add(credential)

    job = ProcessingJob(
        user_id=user.id,
        gmail_account_id=account.id,
        job_type="gmail_import",
        idempotency_key="chk-job-key-1",
        status="running",
        scope_json={"next_page_token": "page_tok_1"},
    )
    db_session.add(job)
    await db_session.commit()

    class PaginatedGmailService:
        def users(self) -> "PaginatedGmailService":
            return self

        def messages(self) -> "PaginatedGmailService":
            return self

        def getProfile(self, **_: object) -> "PaginatedGmailService":
            return self

        def list(self, **kwargs: object) -> "PaginatedGmailService":
            self.last_kwargs = kwargs
            return self

        def execute(self) -> dict[str, object]:
            if hasattr(self, "last_kwargs"):
                return {"messages": [], "nextPageToken": "page_tok_2"}
            return {"historyId": "998877"}

    class FakeValidCredentials:
        def __init__(self, **kwargs: object) -> None:
            self.token = kwargs.get("token", "valid-access")
            self.refresh_token = kwargs.get("refresh_token", "refresh")
            self.expiry = datetime.now(UTC) + timedelta(hours=1)
            self.expired = False

    monkeypatch.setattr(sync_service, "Credentials", FakeValidCredentials)
    monkeypatch.setattr(sync_service, "_load_client_credentials", lambda: ("id", "secret"))
    monkeypatch.setattr(sync_service, "decrypt_secret", lambda value: value.replace("enc-", ""))
    monkeypatch.setattr(sync_service, "encrypt_secret", lambda value: f"enc-{value}")
    monkeypatch.setattr(sync_service, "build", lambda *args, **kwargs: PaginatedGmailService())

    count = await sync_service.fetch_and_ingest_messages(
        db_session,
        account.id,
        max_results=25,
        page_token="page_tok_1",
        job_id=job.id,
    )

    assert count == 0
    await db_session.refresh(job)
    assert job.scope_json.get("next_page_token") == "page_tok_2"

    from sqlalchemy import select
    chk_res = await db_session.execute(
        select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id == account.id)
    )
    checkpoint = chk_res.scalar_one_or_none()
    assert checkpoint is not None
    assert checkpoint.history_id == "998877"
    assert checkpoint.last_successful_sync_at is not None


@pytest.mark.asyncio
async def test_sync_recovers_from_stale_history_id_with_full_reconciliation(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When incremental sync encounters a stale historyId (404), it falls back to full sync."""
    user = AppUser(email="stale-history@example.test")
    db_session.add(user)
    await db_session.flush()
    account = GmailAccount(user_id=user.id, email_address="stale-history@gmail.test", status="active")
    db_session.add(account)
    await db_session.flush()

    credential = OAuthCredential(
        gmail_account_id=account.id,
        encrypted_refresh_token="enc-refresh",
        encrypted_access_token="enc-access",
        access_token_expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    db_session.add(credential)

    # Pre-existing checkpoint with an expired/stale history ID
    checkpoint = SyncCheckpoint(
        gmail_account_id=account.id,
        history_id="112233_stale",
        last_successful_sync_at=datetime.now(UTC) - timedelta(days=10),
        last_attempt_at=datetime.now(UTC) - timedelta(days=10),
    )
    db_session.add(checkpoint)
    await db_session.commit()

    class StaleHistoryError(Exception):
        def __init__(self) -> None:
            super().__init__("History id not found: 112233_stale")
            self.resp = type("Resp", (), {"status": 404})()

    class StaleHistoryGmailService:
        def users(self) -> "StaleHistoryGmailService":
            return self

        def getProfile(self, **_: object) -> "StaleHistoryGmailService":
            return self

        def history(self) -> "StaleHistoryGmailService":
            return self

        def messages(self) -> "StaleHistoryGmailService":
            return self

        def list(self, **kwargs: object) -> "StaleHistoryGmailService":
            # If startHistoryId is in kwargs, this is the history.list call that fails
            if "startHistoryId" in kwargs:
                raise StaleHistoryError()
            return self

        def execute(self) -> dict[str, object]:
            # Returned by getProfile or messages.list
            return {"historyId": "999000_fresh", "messages": []}

    class FakeValidCredentials:
        def __init__(self, **kwargs: object) -> None:
            self.token = kwargs.get("token", "valid-access")
            self.refresh_token = kwargs.get("refresh_token", "refresh")
            self.expiry = datetime.now(UTC) + timedelta(hours=1)
            self.expired = False

    monkeypatch.setattr(sync_service, "Credentials", FakeValidCredentials)
    monkeypatch.setattr(sync_service, "_load_client_credentials", lambda: ("id", "secret"))
    monkeypatch.setattr(sync_service, "decrypt_secret", lambda value: value.replace("enc-", ""))
    monkeypatch.setattr(sync_service, "encrypt_secret", lambda value: f"enc-{value}")
    monkeypatch.setattr(sync_service, "build", lambda *args, **kwargs: StaleHistoryGmailService())

    count = await sync_service.fetch_and_ingest_messages(db_session, account.id)

    # Sync succeeded despite stale history ID
    assert count == 0
    await db_session.refresh(checkpoint)
    assert checkpoint.history_id == "999000_fresh"
    assert checkpoint.last_successful_sync_at is not None
