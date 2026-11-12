import uuid
from typing import Any

from sqlalchemy import ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import JSON

from backend.app.core.config import settings
from backend.app.models.base import Base, UniversalUUID


class AuditEvent(Base):
    """Immutable audit record for privileged and lifecycle operations."""

    __tablename__ = "audit_events"
    __table_args__ = (
        Index("ix_audit_action_created", "action", "created_at"),
        Index("ix_audit_target", "target_type", "target_id"),
    )

    profile_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID,
        ForeignKey("local_profiles.id", ondelete="SET NULL"),
        nullable=True,
        default=lambda: settings.local_profile_id,
        index=True,
    )

    actor: Mapped[str] = mapped_column(String(100), default="user")
    action: Mapped[str] = mapped_column(String(100), index=True)
    target_type: Mapped[str] = mapped_column(String(50))
    target_id: Mapped[str] = mapped_column(String(100))
    result: Mapped[str] = mapped_column(String(50))  # success, failure, denied
    request_id: Mapped[str] = mapped_column(String(50))
    safe_metadata: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), default=dict
    )
