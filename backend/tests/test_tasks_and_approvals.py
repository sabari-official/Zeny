import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import AppError
from backend.app.models.account import AppUser, GmailAccount
from backend.app.models.email import Email, EmailThread
from backend.app.services.tasks.approvals import ActionApprovalEngine, compute_payload_hash
from backend.app.services.tasks.extractor import TaskExtractionService


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {
        "X-Session-Token": settings.local_api_session_secret,
    }


@pytest.mark.asyncio
async def test_task_extraction_service_identifies_actions_and_evidence() -> None:
    """FR-TASK-001, FR-AI-005: Extract action proposals with evidence-backed deadlines."""
    email = Email(
        id=uuid.uuid4(),
        gmail_account_id=uuid.uuid4(),
        gmail_message_id="msg_task_001",
        thread_id=uuid.uuid4(),
        from_address="boss@example.com",
        subject="Action Needed: Final Project Review",
        snippet="Please review the document",
        body_text=(
            "Please review the Q4 financial report by 2026-11-15. "
            "We need to submit before Dec 1."
        ),
        internal_date=datetime.now(UTC),
        content_hash="hash123",
    )

    proposals = TaskExtractionService.extract_from_email(email)
    assert len(proposals) >= 1

    first = proposals[0]
    assert "review the q4 financial report" in first.title.lower()
    assert first.due_at is not None
    assert first.due_date_evidence is not None
    assert "2026-11-15" in first.due_date_evidence or "Dec 1" in first.due_date_evidence


@pytest.mark.asyncio
async def test_task_crud_lifecycle_and_account_scoping(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    """FR-TASK-001, FR-TASK-002: Test task creation, update status, and account scoping."""
    user = AppUser(email="taskuser@example.com", full_name="Task User")
    db_session.add(user)
    await db_session.flush()

    acct = GmailAccount(
        user_id=user.id,
        email_address="taskuser@example.com",
        status="active",
    )
    db_session.add(acct)
    await db_session.commit()

    # 1. Create a task
    create_resp = await client.post(
        "/api/v1/tasks",
        json={
            "account_id": str(acct.id),
            "title": "Prepare board slides",
            "description": "Evidence from strategy email",
        },
        headers=auth_headers,
    )
    assert create_resp.status_code == 201
    task_data = create_resp.json()
    task_id = task_data["id"]
    assert task_data["status"] == "accepted"

    # 2. Update task status to completed
    patch_resp = await client.patch(
        f"/api/v1/tasks/{task_id}",
        json={"status": "completed"},
        headers=auth_headers,
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "completed"

    # 3. List tasks
    list_resp = await client.get(
        f"/api/v1/tasks?account_id={acct.id}&status=completed",
        headers=auth_headers,
    )
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert len(items) == 1
    assert items[0]["id"] == task_id

    # 4. Delete task
    del_resp = await client.delete(
        f"/api/v1/tasks/{task_id}",
        headers=auth_headers,
    )
    assert del_resp.status_code == 204


@pytest.mark.asyncio
async def test_task_creation_rejects_source_email_from_another_account(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    user = AppUser(email="task_scope_user@example.com")
    db_session.add(user)
    await db_session.flush()
    account_a = GmailAccount(user_id=user.id, email_address="a@example.com", status="active")
    account_b = GmailAccount(user_id=user.id, email_address="b@example.com", status="active")
    db_session.add_all([account_a, account_b])
    await db_session.flush()
    thread = EmailThread(
        gmail_account_id=account_b.id,
        gmail_thread_id="thread-task-cross-account",
        last_message_at=datetime.now(UTC),
    )
    db_session.add(thread)
    await db_session.flush()
    email = Email(
        gmail_account_id=account_b.id,
        thread_id=thread.id,
        gmail_message_id="message-task-cross-account",
        internal_date=datetime.now(UTC),
        from_address="sender@example.com",
        content_hash="task-cross-account-hash",
    )
    db_session.add(email)
    await db_session.commit()

    response = await client.post(
        "/api/v1/tasks",
        headers=auth_headers,
        json={
            "account_id": str(account_a.id),
            "title": "Cross-account task",
            "source_email_id": str(email.id),
        },
    )
    assert response.status_code == 404
    assert response.json()["error"]["message"] == "Source email not found for the selected account."


@pytest.mark.asyncio
async def test_action_approval_engine_cryptographic_verification(
    db_session: AsyncSession,
) -> None:
    """FR-ACT-001, FR-ACT-002: Exact payload hash verification, expiration, and single-use gate."""
    user = AppUser(email="approver@example.com", full_name="Approver")
    db_session.add(user)
    await db_session.flush()

    acct = GmailAccount(
        user_id=user.id,
        email_address="approver@example.com",
        status="active",
    )
    db_session.add(acct)
    await db_session.commit()

    engine = ActionApprovalEngine(db_session)
    valid_payload = {"recipient": "client@example.com", "draft_id": "draft_987"}
    tampered_payload = {"recipient": "client@example.com", "draft_id": "draft_TAMPERED"}

    # 1. Stage proposal
    expires_at = datetime.now(UTC) + timedelta(minutes=10)
    approval = await engine.stage_proposal(
        user_id=user.id,
        gmail_account_id=acct.id,
        action_type="create_draft",
        target_reference="threads/123",
        payload=valid_payload,
        expires_at=expires_at,
    )
    assert approval.status == "pending"
    assert approval.payload_hash == compute_payload_hash(valid_payload)

    # 2. Reject tampered payload during approval
    with pytest.raises(AppError) as exc:
        await engine.approve_proposal(
            user_id=user.id, approval_id=approval.id, payload=tampered_payload
        )
    assert exc.value.code == "PAYLOAD_HASH_MISMATCH"

    # 3. Approve with valid payload
    approved = await engine.approve_proposal(
        user_id=user.id, approval_id=approval.id, payload=valid_payload
    )
    assert approved.status == "approved"

    # 4. Consume single-use approval
    consumed = await engine.consume_approval(
        user_id=user.id, approval_id=approval.id, payload=valid_payload
    )
    assert consumed.status == "consumed"

    # 5. Re-executing single-use approval must fail
    with pytest.raises(AppError) as exc_reconsume:
        await engine.consume_approval(
            user_id=user.id, approval_id=approval.id, payload=valid_payload
        )
    assert exc_reconsume.value.code == "INVALID_APPROVAL_STATE"


@pytest.mark.asyncio
async def test_task_extraction_endpoint_persists_evidence_grounded_items(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    """Verifies that the /tasks/extract/{email_id} endpoint creates grounded suggested tasks without mock data."""
    user = AppUser(email="extract_test@example.com", full_name="Extract Tester")
    db_session.add(user)
    await db_session.flush()

    account = GmailAccount(
        user_id=user.id,
        profile_id=settings.local_profile_id,
        email_address="extract_test@gmail.com",
        status="active",
    )
    db_session.add(account)
    await db_session.flush()

    thread = EmailThread(
        gmail_account_id=account.id,
        gmail_thread_id="th_extract_01",
        subject_normalized="Action Required: Quarterly Audit",
    )
    db_session.add(thread)
    await db_session.flush()

    email = Email(
        gmail_account_id=account.id,
        thread_id=thread.id,
        gmail_message_id="msg_extract_01",
        from_address="compliance@example.com",
        subject="Action Required: Quarterly Audit",
        body_text="Please submit the compliance audit documents by 2026-12-15.",
        snippet="Please submit the compliance audit documents",
        internal_date=datetime.now(UTC),
        content_hash="hash_extract_01",
    )
    db_session.add(email)
    await db_session.commit()

    # 1. Trigger extraction endpoint
    res = await client.post(
        f"/api/v1/tasks/extract/{email.id}?account_id={account.id}",
        headers=auth_headers,
    )
    assert res.status_code == 200
    tasks_data = res.json()
    assert len(tasks_data) >= 1
    extracted_task = tasks_data[0]
    assert extracted_task["status"] == "suggested"
    assert extracted_task["source_email_id"] == str(email.id)
    assert extracted_task["due_date_evidence"] is not None
    assert "2026-12-15" in extracted_task["due_date_evidence"]

    # 2. Idempotency test: calling it again must not duplicate tasks
    res_repeat = await client.post(
        f"/api/v1/tasks/extract/{email.id}?account_id={account.id}",
        headers=auth_headers,
    )
    assert res_repeat.status_code == 200
    assert len(res_repeat.json()) == len(tasks_data)
