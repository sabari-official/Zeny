import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import JSON

from backend.app.core.config import settings
from backend.app.models.base import Base, UniversalUUID


class ProcessingJob(Base):
    """
    Durable manual-only processing job state machine.
    Enforces that processing jobs originate strictly from deliberate user actions.
    """

    __tablename__ = "processing_jobs"
    __table_args__ = (
        UniqueConstraint("user_id", "idempotency_key", name="uq_user_job_idempotency"),
        Index("ix_jobs_user_status", "user_id", "status"),
        Index("ix_jobs_account_status", "gmail_account_id", "status"),
    )

    profile_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID,
        ForeignKey("local_profiles.id", ondelete="SET NULL"),
        nullable=True,
        default=lambda: settings.local_profile_id,
        index=True,
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("app_users.id", ondelete="CASCADE"), index=True
    )
    gmail_account_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID,
        ForeignKey("gmail_accounts.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    job_type: Mapped[str] = mapped_column(String(50), index=True)
    status: Mapped[str] = mapped_column(
        String(50), default="queued", index=True
    )  # queued, running, completed, failed, cancelled, interrupted
    trigger_source: Mapped[str] = mapped_column(String(50), default="user_action")
    scope_json: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), default=dict
    )
    idempotency_key: Mapped[str] = mapped_column(String(100), index=True)

    progress_current: Mapped[int] = mapped_column(Integer, default=0)
    progress_total: Mapped[int] = mapped_column(Integer, default=0)

    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancel_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    safe_error_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    safe_error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
