import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import PolicyViolationError
from backend.app.db.repositories.job_repository import JobRepository
from backend.app.jobs.state_machine import (
    InvalidJobStateTransitionError,
    reconcile_interrupted_jobs_on_startup,
    transition_job_status,
)
from backend.app.models.account import AppUser, LocalProfile
from backend.app.models.jobs import ProcessingJob


@pytest.mark.asyncio
async def test_job_state_machine_valid_lifecycle(db_session: AsyncSession) -> None:
    """Verify queued -> running -> completed transition lifecycle."""
    user = AppUser(email="testuser@example.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    repo = JobRepository(db_session)
    job, created = await repo.get_or_create_job(
        user_id=user.id,
        job_type="gmail_import",
        idempotency_key="import-key-1",
        trigger_source="user_action",
    )
    assert created is True
    assert job.status == "queued"
    assert job.started_at is None

    # Transition to running
    job = await transition_job_status(db_session, job, "running")
    assert job.status == "running"
    assert job.started_at is not None

    # Transition to completed
    job = await transition_job_status(db_session, job, "completed")
    assert job.status == "completed"
    assert job.finished_at is not None


@pytest.mark.asyncio
async def test_job_state_machine_blocks_illegal_transitions(db_session: AsyncSession) -> None:
    """Verify illegal transitions (e.g., completed -> running) are strictly rejected."""
    user = AppUser(email="testuser2@example.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    repo = JobRepository(db_session)
    job, _ = await repo.get_or_create_job(
        user_id=user.id,
        job_type="gmail_sync",
        idempotency_key="sync-key-1",
        trigger_source="user_action",
    )
    job = await transition_job_status(db_session, job, "running")
    job = await transition_job_status(db_session, job, "completed")

    # Completed job cannot transition back to running
    with pytest.raises(InvalidJobStateTransitionError):
        await transition_job_status(db_session, job, "running")


@pytest.mark.asyncio
async def test_startup_reconciles_interrupted_jobs_without_resuming(
    db_session: AsyncSession,
) -> None:
    """
    Non-negotiable test (ADR-007):
    Jobs left in 'running' or 'queued' on startup are marked 'interrupted'.
    They must never automatically resume.
    """
    user = AppUser(email="testuser3@example.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    repo = JobRepository(db_session)
    job1, _ = await repo.get_or_create_job(
        user_id=user.id,
        job_type="gmail_import",
        idempotency_key="import-key-2",
        trigger_source="user_action",
    )
    job2, _ = await repo.get_or_create_job(
        user_id=user.id,
        job_type="email_indexing",
        idempotency_key="index-key-1",
        trigger_source="user_action",
    )
    await transition_job_status(db_session, job2, "running")

    # Simulate crash/reboot startup reconciliation
    reconciled_count = await reconcile_interrupted_jobs_on_startup(db_session)
    assert reconciled_count == 2

    reloaded_job1 = await repo.get_job_by_id(user.id, job1.id)
    reloaded_job2 = await repo.get_job_by_id(user.id, job2.id)

    assert reloaded_job1.status == "interrupted"
    assert reloaded_job2.status == "interrupted"
    assert reloaded_job1.safe_error_code == "INTERRUPTED_ON_SHUTDOWN"


@pytest.mark.asyncio
async def test_job_idempotency_guarantee(db_session: AsyncSession) -> None:
    """Repeated create job calls with identical idempotency key do not duplicate work."""
    user = AppUser(email="testuser4@example.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    repo = JobRepository(db_session)
    job_first, created_first = await repo.get_or_create_job(
        user_id=user.id,
        job_type="gmail_sync",
        idempotency_key="idempotent-key-42",
        trigger_source="user_action",
    )
    assert created_first is True

    job_second, created_second = await repo.get_or_create_job(
        user_id=user.id,
        job_type="gmail_sync",
        idempotency_key="idempotent-key-42",
        trigger_source="user_action",
    )
    assert created_second is False
    assert job_first.id == job_second.id


@pytest.mark.asyncio
async def test_rejects_non_user_action_triggers(db_session: AsyncSession) -> None:
    """Any attempt to trigger background work not marked 'user_action' fails."""
    user = AppUser(email="testuser5@example.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    repo = JobRepository(db_session)
    with pytest.raises(PolicyViolationError):
        await repo.get_or_create_job(
            user_id=user.id,
            job_type="gmail_sync",
            idempotency_key="timer-trigger",
            trigger_source="cron_timer",  # Banned
        )


@pytest.mark.asyncio
async def test_job_reconciliation_does_not_touch_another_profile(
    db_session: AsyncSession,
) -> None:
    user = AppUser(email="other-job-profile@example.com")
    profile = LocalProfile(display_name="Another profile")
    db_session.add_all([user, profile])
    await db_session.flush()
    foreign_job = ProcessingJob(
        user_id=user.id,
        profile_id=profile.id,
        job_type="gmail_import",
        status="queued",
        idempotency_key="foreign-profile-job",
    )
    db_session.add(foreign_job)
    await db_session.commit()

    reconciled = await reconcile_interrupted_jobs_on_startup(db_session, settings.local_profile_id)
    await db_session.refresh(foreign_job)
    assert reconciled == 0
    assert foreign_job.status == "queued"
