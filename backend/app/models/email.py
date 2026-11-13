import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from backend.app.models.base import Base, UniversalUUID


class EmailThread(Base):
    """Conversation thread aggregating related emails."""

    __tablename__ = "email_threads"
    __table_args__ = (
        UniqueConstraint("gmail_account_id", "gmail_thread_id", name="uq_account_thread_id"),
        Index("ix_threads_account_last_message", "gmail_account_id", "last_message_at"),
    )

    gmail_account_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("gmail_accounts.id", ondelete="CASCADE"), index=True
    )
    gmail_thread_id: Mapped[str] = mapped_column(String(100), index=True)
    subject_normalized: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Relationships
    messages: Mapped[list["Email"]] = relationship(
        "Email",
        back_populates="thread",
        cascade="all, delete-orphan",
        order_by="Email.internal_date",
    )


class Email(Base):
    """Imported email message record."""

    __tablename__ = "emails"
    __table_args__ = (
        UniqueConstraint("gmail_account_id", "gmail_message_id", name="uq_account_message_id"),
        Index("ix_emails_account_internal_date", "gmail_account_id", "internal_date"),
        Index("ix_emails_account_thread", "gmail_account_id", "thread_id"),
    )

    gmail_account_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("gmail_accounts.id", ondelete="CASCADE"), index=True
    )
    thread_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("email_threads.id", ondelete="CASCADE"), index=True
    )
    gmail_message_id: Mapped[str] = mapped_column(String(100), index=True)
    internal_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)

    from_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    from_address: Mapped[str] = mapped_column(String(255), index=True)
    subject: Mapped[str | None] = mapped_column(Text, nullable=True)
    snippet: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Safe representations
    body_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    body_html_sanitized: Mapped[str | None] = mapped_column(Text, nullable=True)

    provider_labels: Mapped[list[str]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), default=list
    )
    is_unread: Mapped[bool] = mapped_column(Boolean, default=True)
    is_starred: Mapped[bool] = mapped_column(Boolean, default=False)
    content_hash: Mapped[str] = mapped_column(String(64), index=True)

    # Real AI Enrichment Metadata (stored once, cached for instantaneous UI loads)
    ai_category: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)
    ai_subcategory: Mapped[str | None] = mapped_column(String(50), nullable=True)
    ai_priority: Mapped[str | None] = mapped_column(String(20), nullable=True)  # low, normal, high, critical
    ai_intent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ai_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_urgent: Mapped[bool] = mapped_column(Boolean, default=False)
    needs_reply_soon: Mapped[bool] = mapped_column(Boolean, default=False)
    is_action_required: Mapped[bool] = mapped_column(Boolean, default=False)
    ai_enriched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ai_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Relationships
    thread: Mapped[EmailThread] = relationship("EmailThread", back_populates="messages")
    recipients: Mapped[list["EmailRecipient"]] = relationship(
        "EmailRecipient", back_populates="email", cascade="all, delete-orphan"
    )
    attachments: Mapped[list["EmailAttachment"]] = relationship(
        "EmailAttachment", back_populates="email", cascade="all, delete-orphan"
    )


class EmailRecipient(Base):
    """Normalized recipients (to, cc, bcc) for emails."""

    __tablename__ = "email_recipients"

    email_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("emails.id", ondelete="CASCADE"), index=True
    )
    recipient_type: Mapped[str] = mapped_column(String(10))  # to, cc, bcc
    display_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    email_address: Mapped[str] = mapped_column(String(255), index=True)

    # Relationships
    email: Mapped[Email] = relationship("Email", back_populates="recipients")


class EmailAttachment(Base):
    """Metadata and local reference for email attachments."""

    __tablename__ = "email_attachments"

    email_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("emails.id", ondelete="CASCADE"), index=True
    )
    gmail_attachment_id: Mapped[str] = mapped_column(String(255))
    filename: Mapped[str] = mapped_column(String(255))
    mime_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    download_status: Mapped[str] = mapped_column(String(50), default="metadata_only")
    local_storage_ref: Mapped[str | None] = mapped_column(String(500), nullable=True)

    # Relationships
    email: Mapped[Email] = relationship("Email", back_populates="attachments")
