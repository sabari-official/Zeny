import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import PolicyViolationError
from backend.app.models.jobs import ProcessingJob
from backend.app.observability.logging import get_logger

logger = get_logger("jobs.state_machine")

# Legal state machine transitions
ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "queued": {"running", "cancelled"},
    "running": {"completed", "failed", "cancelled", "interrupted"},
    "interrupted": {"queued"},  # Only via explicit user resume
    "failed": {"queued"},  # Only via explicit user retry
    "completed": set(),  # Terminal state
    "cancelled": set(),  # Terminal state
}


class InvalidJobStateTransitionError(PolicyViolationError):
    def __init__(self, current_status: str, target_status: str):
        super().__init__(
            f"Illegal job state transition from '{current_status}' to '{target_status}'"
        )


async def transition_job_status(
    session: AsyncSession,
    job: ProcessingJob,
    target_status: str,
    safe_error_code: str | None = None,
    safe_error_message: str | None = None,
) -> ProcessingJob:
    """
    Validates and performs a legal state transition on a processing job.
    Enforces terminal state safety and timestamps.
    """
    allowed = ALLOWED_TRANSITIONS.get(job.status, set())
    if target_status not in allowed:
        raise InvalidJobStateTransitionError(job.status, target_status)

    now = datetime.now(UTC)
    previous_status = job.status
    job.status = target_status

    if target_status == "running" and not job.started_at:
        job.started_at = now
    elif target_status in ("completed", "failed", "cancelled", "interrupted"):
        job.finished_at = now

    if safe_error_code:
        job.safe_error_code = safe_error_code
    if safe_error_message:
        job.safe_error_message = safe_error_message

    await session.commit()
    await session.refresh(job)

    logger.info(
        "job_status_transitioned",
        job_id=str(job.id),
        previous_status=previous_status,
        new_status=target_status,
        job_type=job.job_type,
    )
    return job


async def reconcile_interrupted_jobs_on_startup(
    session: AsyncSession, profile_id: uuid.UUID | None = None
) -> int:
    """
    Non-negotiable startup check (ADR-007):
    Any job that was 'queued' or 'running' when the app last terminated
    must be marked 'interrupted'.
    Crucially: NEVER automatically resume or start them.
    """
    stmt = (
        update(ProcessingJob)
        .where(
            ProcessingJob.status.in_(["queued", "running"]),
            ProcessingJob.profile_id == (profile_id or settings.local_profile_id),
        )
        .values(
            status="interrupted",
            finished_at=datetime.now(UTC),
            safe_error_code="INTERRUPTED_ON_SHUTDOWN",
            safe_error_message=(
                "Job was interrupted by app exit or system shutdown. "
                "User action required to resume."
            ),
        )
    )
    result: Any = await session.execute(stmt)
    await session.commit()
    count = int(getattr(result, "rowcount", 0))

    if count > 0:
        logger.warning("startup_reconciled_interrupted_jobs", count=count)
    return count
