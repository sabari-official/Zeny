import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.app.models.base import Base, UniversalUUID


class ActionItem(Base):
    """Evidence-grounded follow-up tasks suggested by AI and confirmed by the user."""

    __tablename__ = "action_items"
    __table_args__ = (
        Index("ix_tasks_user_status", "user_id", "status"),
        Index("ix_tasks_account_status", "gmail_account_id", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("app_users.id", ondelete="CASCADE"), index=True
    )
    gmail_account_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("gmail_accounts.id", ondelete="CASCADE"), index=True
    )
    source_email_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID, ForeignKey("emails.id", ondelete="SET NULL"), nullable=True, index=True
    )

    title: Mapped[str] = mapped_column(String(500))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    due_date_evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(50), default="suggested", index=True
    )  # suggested, accepted, dismissed, completed
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)


class ActionApproval(Base):
    """Cryptographic approval envelope for any future Gmail mutations."""

    __tablename__ = "action_approvals"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("app_users.id", ondelete="CASCADE"), index=True
    )
    gmail_account_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("gmail_accounts.id", ondelete="CASCADE"), index=True
    )

    action_type: Mapped[str] = mapped_column(String(50))
    target_reference: Mapped[str] = mapped_column(String(255))
    payload_hash: Mapped[str] = mapped_column(String(64))  # SHA-256 of exact payload
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(
        String(50), default="pending"
    )  # pending, approved, consumed, rejected, expired
