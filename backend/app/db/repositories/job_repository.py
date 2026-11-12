import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import NotFoundError, PolicyViolationError
from backend.app.models.jobs import ProcessingJob


class JobRepository:
    """
    Repository for managing manual-only processing jobs.
    Enforces idempotency and user scoping.
    """

    def __init__(self, session: AsyncSession):
        self.session = session

    async def update_job_status(
        self,
        job_id: uuid.UUID,
        status: str,
        safe_error_message: str | None = None,
        safe_error_code: str | None = None,
    ) -> ProcessingJob:
        """Persist a permitted transition for a user initiated job."""
        allowed_statuses = {"running", "completed", "failed", "cancelled"}
        if status not in allowed_statuses:
            raise PolicyViolationError("Unsupported processing job state transition")

        job = await self.session.get(ProcessingJob, job_id)
        if not job or job.profile_id != settings.local_profile_id:
            raise NotFoundError(f"Job '{job_id}' not found")
        if job.status not in {"queued", "running"}:
            raise PolicyViolationError("A terminal processing job cannot be changed")

        now = datetime.now(UTC)
        if status == "running" and job.started_at is None:
            job.started_at = now
        if status in {"completed", "failed", "cancelled"}:
            job.finished_at = now
        job.status = status
        job.safe_error_message = safe_error_message[:500] if safe_error_message else None
        job.safe_error_code = safe_error_code[:100] if safe_error_code else None
        await self.session.commit()
        await self.session.refresh(job)
        return job

    async def get_or_create_job(
        self,
        user_id: uuid.UUID,
        job_type: str,
        idempotency_key: str,
        trigger_source: str = "user_action",
        gmail_account_id: uuid.UUID | None = None,
        scope_json: dict[str, Any] | None = None,
        progress_total: int = 0,
    ) -> tuple[ProcessingJob, bool]:
        """
        Idempotent job creation. If a job with this idempotency key already exists
        for the user, returns the existing job and created=False.
        """
        if not trigger_source or trigger_source != "user_action":
            raise PolicyViolationError("Processing jobs must originate strictly from a user action")

        # 1. Check existing job
        stmt = select(ProcessingJob).where(
            ProcessingJob.user_id == user_id,
            ProcessingJob.idempotency_key == idempotency_key,
            ProcessingJob.profile_id == settings.local_profile_id,
        )
        result = await self.session.execute(stmt)
        existing = result.scalar_one_or_none()
        if existing:
            return existing, False

        # 2. Create new job
        new_job = ProcessingJob(
            user_id=user_id,
            profile_id=settings.local_profile_id,
            gmail_account_id=gmail_account_id,
            job_type=job_type,
            status="queued",
            trigger_source=trigger_source,
            idempotency_key=idempotency_key,
            scope_json=scope_json or {},
            progress_total=progress_total,
        )
        self.session.add(new_job)
        await self.session.commit()
        await self.session.refresh(new_job)
        return new_job, True

    async def get_job_by_id(
        self,
        user_id: uuid.UUID,
        job_id: uuid.UUID,
    ) -> ProcessingJob:
        """Retrieves a processing job for the user."""
        stmt = select(ProcessingJob).where(
            ProcessingJob.id == job_id,
            ProcessingJob.user_id == user_id,
            ProcessingJob.profile_id == settings.local_profile_id,
        )
        result = await self.session.execute(stmt)
        job = result.scalar_one_or_none()
        if not job:
            raise NotFoundError(f"Job '{job_id}' not found")
        return job

    async def list_jobs_for_user(
        self,
        user_id: uuid.UUID,
        limit: int = 50,
    ) -> Sequence[ProcessingJob]:
        """Lists recent processing jobs for user dashboard and job center."""
        stmt = (
            select(ProcessingJob)
            .where(
                ProcessingJob.user_id == user_id,
                ProcessingJob.profile_id == settings.local_profile_id,
            )
            .order_by(ProcessingJob.created_at.desc())
            .limit(limit)
        )
        result = await self.session.execute(stmt)
        return result.scalars().all()
