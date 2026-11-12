import logging
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import NotFoundError, PolicyViolationError
from backend.app.db.session import get_db
from backend.app.models.account import GmailAccount
from backend.app.models.email import Email
from backend.app.models.tasks import ActionApproval, ActionItem
from backend.app.services.tasks.approvals import ActionApprovalEngine

logger = logging.getLogger("gmail_agent.api.tasks")

router = APIRouter(prefix="/tasks", tags=["Tasks"])


class TaskResponse(BaseModel):
    id: uuid.UUID
    gmail_account_id: uuid.UUID
    source_email_id: uuid.UUID | None
    title: str
    description: str | None
    due_at: datetime | None
    due_date_evidence: str | None
    status: str
    confidence: float | None
    created_at: datetime
    updated_at: datetime


class TaskCreateRequest(BaseModel):
    account_id: uuid.UUID
    title: str = Field(..., min_length=1, max_length=500)
    description: str | None = None
    due_at: datetime | None = None
    due_date_evidence: str | None = None
    source_email_id: uuid.UUID | None = None


class TaskUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=500)
    description: str | None = None
    due_at: datetime | None = None
    status: str | None = Field(
        default=None, description="suggested, accepted, dismissed, completed"
    )


class ApprovalResponse(BaseModel):
    id: uuid.UUID
    action_type: str
    target_reference: str
    payload_hash: str
    status: str
    expires_at: datetime
    approved_at: datetime | None
    consumed_at: datetime | None


class ApprovalStageRequest(BaseModel):
    account_id: uuid.UUID
    action_type: str = Field(..., max_length=50)
    target_reference: str = Field(..., max_length=255)
    payload: dict
    expires_in_seconds: int = Field(default=3600, ge=60, le=86400)


class ApprovalConfirmRequest(BaseModel):
    payload: dict


@router.get("", response_model=list[TaskResponse])
async def list_tasks(
    account_id: uuid.UUID | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
) -> list[TaskResponse]:
    """List tasks scoped to the account or all authorized accounts."""
    query = (
        select(ActionItem)
        .join(GmailAccount, ActionItem.gmail_account_id == GmailAccount.id)
        .where(GmailAccount.profile_id == settings.local_profile_id)
    )
    if account_id:
        query = query.where(ActionItem.gmail_account_id == account_id)
    if status_filter:
        query = query.where(ActionItem.status == status_filter)

    query = query.order_by(ActionItem.created_at.desc()).offset(offset).limit(limit)
    res = await db.execute(query)
    tasks = res.scalars().all()

    return [
        TaskResponse(
            id=t.id,
            gmail_account_id=t.gmail_account_id,
            source_email_id=t.source_email_id,
            title=t.title,
            description=t.description,
            due_at=t.due_at,
            due_date_evidence=t.due_date_evidence,
            status=t.status,
            confidence=t.confidence,
            created_at=t.created_at,
            updated_at=t.updated_at,
        )
        for t in tasks
    ]


@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreateRequest,
    db: AsyncSession = Depends(get_db),
) -> TaskResponse:
    """Manually create or register a follow-up task."""
    acct = await db.scalar(
        select(GmailAccount).where(
            GmailAccount.id == payload.account_id,
            GmailAccount.profile_id == settings.local_profile_id,
        )
    )
    if not acct or acct.status == "deleted":
        raise NotFoundError("Account not found or access denied.")
    if payload.source_email_id:
        source_email = await db.scalar(
            select(Email.id).where(
                Email.id == payload.source_email_id,
                Email.gmail_account_id == acct.id,
            )
        )
        if source_email is None:
            raise NotFoundError("Source email not found for the selected account.")

    task = ActionItem(
        user_id=acct.user_id,
        gmail_account_id=payload.account_id,
        source_email_id=payload.source_email_id,
        title=payload.title,
        description=payload.description,
        due_at=payload.due_at,
        due_date_evidence=payload.due_date_evidence,
        status="accepted",  # Manually user-created tasks start as accepted
        confidence=1.0,
    )
    db.add(task)
    await db.commit()
    await db.refresh(task)

    return TaskResponse(
        id=task.id,
        gmail_account_id=task.gmail_account_id,
        source_email_id=task.source_email_id,
        title=task.title,
        description=task.description,
        due_at=task.due_at,
        due_date_evidence=task.due_date_evidence,
        status=task.status,
        confidence=task.confidence,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


@router.post("/extract/{email_id}", response_model=list[TaskResponse])
async def extract_tasks_from_email(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    db: AsyncSession = Depends(get_db),
) -> list[TaskResponse]:
    """
    Extracts action items and follow-ups with verbatim evidence quotes
    from an authorized email, persisting them with status='suggested'.
    """
    acct = await db.scalar(
        select(GmailAccount).where(
            GmailAccount.id == account_id,
            GmailAccount.profile_id == settings.local_profile_id,
        )
    )
    if not acct or acct.status == "deleted":
        raise NotFoundError("Account not found or access denied.")

    email = await db.scalar(
        select(Email).where(
            Email.id == email_id,
            Email.gmail_account_id == acct.id,
        )
    )
    if not email:
        raise NotFoundError("Email not found for the selected account.")

    from backend.app.services.tasks.extractor import TaskExtractionService

    proposals = TaskExtractionService.extract_from_email(email)
    created_tasks: list[ActionItem] = []

    for prop in proposals:
        existing = await db.scalar(
            select(ActionItem).where(
                ActionItem.source_email_id == email.id,
                ActionItem.title == prop.title,
            )
        )
        if not existing:
            new_item = TaskExtractionService.to_action_item_model(
                prop,
                user_id=acct.user_id,
                gmail_account_id=acct.id,
            )
            db.add(new_item)
            created_tasks.append(new_item)

    if created_tasks:
        await db.commit()
        for t in created_tasks:
            await db.refresh(t)

    all_email_tasks = (
        await db.execute(
            select(ActionItem)
            .where(ActionItem.source_email_id == email.id)
            .order_by(ActionItem.created_at.desc())
        )
    ).scalars().all()

    return [
        TaskResponse(
            id=t.id,
            gmail_account_id=t.gmail_account_id,
            source_email_id=t.source_email_id,
            title=t.title,
            description=t.description,
            due_at=t.due_at,
            due_date_evidence=t.due_date_evidence,
            status=t.status,
            confidence=t.confidence,
            created_at=t.created_at,
            updated_at=t.updated_at,
        )
        for t in all_email_tasks
    ]


@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: uuid.UUID,
    payload: TaskUpdateRequest,
    db: AsyncSession = Depends(get_db),
) -> TaskResponse:
    """Update task state (accept, dismiss, complete, or edit title/due date)."""
    task = await db.scalar(
        select(ActionItem)
        .join(GmailAccount, ActionItem.gmail_account_id == GmailAccount.id)
        .where(ActionItem.id == task_id, GmailAccount.profile_id == settings.local_profile_id)
    )
    if not task:
        raise NotFoundError("Task not found or access denied.")

    valid_statuses = {"suggested", "accepted", "dismissed", "completed"}
    if payload.status:
        if payload.status not in valid_statuses:
            raise PolicyViolationError(
                f"Status must be one of: {', '.join(sorted(valid_statuses))}"
            )
        task.status = payload.status

    if payload.title is not None:
        task.title = payload.title
    if payload.description is not None:
        task.description = payload.description
    if payload.due_at is not None:
        task.due_at = payload.due_at

    await db.commit()
    await db.refresh(task)

    return TaskResponse(
        id=task.id,
        gmail_account_id=task.gmail_account_id,
        source_email_id=task.source_email_id,
        title=task.title,
        description=task.description,
        due_at=task.due_at,
        due_date_evidence=task.due_date_evidence,
        status=task.status,
        confidence=task.confidence,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a task."""
    task = await db.scalar(
        select(ActionItem)
        .join(GmailAccount, ActionItem.gmail_account_id == GmailAccount.id)
        .where(ActionItem.id == task_id, GmailAccount.profile_id == settings.local_profile_id)
    )
    if not task:
        raise NotFoundError("Task not found or access denied.")

    await db.delete(task)
    await db.commit()


# --- Action Approvals Sub-routes (FR-ACT-001, FR-ACT-002) ---


@router.post(
    "/approvals/stage",
    response_model=ApprovalResponse,
    status_code=status.HTTP_201_CREATED,
)
async def stage_action_proposal(
    payload: ApprovalStageRequest,
    db: AsyncSession = Depends(get_db),
) -> ApprovalResponse:
    """Stage an action proposal with exact cryptographic payload hash."""
    acct = await db.scalar(
        select(GmailAccount).where(
            GmailAccount.id == payload.account_id,
            GmailAccount.profile_id == settings.local_profile_id,
        )
    )
    if not acct or acct.status == "deleted":
        raise NotFoundError("Account not found or access denied.")

    engine = ActionApprovalEngine(db)
    from datetime import timedelta

    expires_at = datetime.now(UTC).replace(microsecond=0) + timedelta(
        seconds=payload.expires_in_seconds
    )

    approval = await engine.stage_proposal(
        user_id=acct.user_id,
        gmail_account_id=payload.account_id,
        action_type=payload.action_type,
        target_reference=payload.target_reference,
        payload=payload.payload,
        expires_at=expires_at,
    )

    return ApprovalResponse(
        id=approval.id,
        action_type=approval.action_type,
        target_reference=approval.target_reference,
        payload_hash=approval.payload_hash,
        status=approval.status,
        expires_at=approval.expires_at,
        approved_at=approval.approved_at,
        consumed_at=approval.consumed_at,
    )


@router.post("/approvals/{approval_id}/approve", response_model=ApprovalResponse)
async def approve_action_proposal(
    approval_id: uuid.UUID,
    payload: ApprovalConfirmRequest,
    db: AsyncSession = Depends(get_db),
) -> ApprovalResponse:
    """User-confirmed approval matching exact cryptographic payload hash."""
    engine = ActionApprovalEngine(db)
    stmt = (
        select(ActionApproval)
        .join(GmailAccount, ActionApproval.gmail_account_id == GmailAccount.id)
        .where(
            ActionApproval.id == approval_id, GmailAccount.profile_id == settings.local_profile_id
        )
    )
    res = await db.execute(stmt)
    approval_rec = res.scalar_one_or_none()
    if not approval_rec:
        raise NotFoundError("Approval request not found.")

    approval = await engine.approve_proposal(
        user_id=approval_rec.user_id, approval_id=approval_id, payload=payload.payload
    )
    return ApprovalResponse(
        id=approval.id,
        action_type=approval.action_type,
        target_reference=approval.target_reference,
        payload_hash=approval.payload_hash,
        status=approval.status,
        expires_at=approval.expires_at,
        approved_at=approval.approved_at,
        consumed_at=approval.consumed_at,
    )


@router.post("/approvals/{approval_id}/execute", response_model=ApprovalResponse)
async def execute_action_proposal(
    approval_id: uuid.UUID,
    payload: ApprovalConfirmRequest,
    db: AsyncSession = Depends(get_db),
) -> ApprovalResponse:
    """Single-use execution gate.

    Verifies status='approved', payload match, not expired.
    FR-ACT-001: Backend mutations disabled by default.
    """
    engine = ActionApprovalEngine(db)
    stmt = (
        select(ActionApproval)
        .join(GmailAccount, ActionApproval.gmail_account_id == GmailAccount.id)
        .where(
            ActionApproval.id == approval_id, GmailAccount.profile_id == settings.local_profile_id
        )
    )
    res = await db.execute(stmt)
    approval_rec = res.scalar_one_or_none()
    if not approval_rec:
        raise NotFoundError("Approval request not found.")

    approval = await engine.consume_approval(
        user_id=approval_rec.user_id, approval_id=approval_id, payload=payload.payload
    )
    return ApprovalResponse(
        id=approval.id,
        action_type=approval.action_type,
        target_reference=approval.target_reference,
        payload_hash=approval.payload_hash,
        status=approval.status,
        expires_at=approval.expires_at,
        approved_at=approval.approved_at,
        consumed_at=approval.consumed_at,
    )
