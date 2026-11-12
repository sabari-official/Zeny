import uuid
from typing import Any

from sqlalchemy import ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

try:
    from pgvector.sqlalchemy import Vector

    vector_type = Vector(768)
except ImportError:
    vector_type = JSONB

from backend.app.core.config import settings
from backend.app.models.base import Base, UniversalUUID


class EmailEmbedding(Base):
    """Semantic vector representation of an imported email."""

    __tablename__ = "email_embeddings"
    __table_args__ = (
        UniqueConstraint("email_id", "model_id", "content_hash", name="uq_email_model_embedding"),
        Index("ix_embeddings_account", "gmail_account_id"),
    )

    gmail_account_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("gmail_accounts.id", ondelete="CASCADE"), index=True
    )
    email_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("emails.id", ondelete="CASCADE"), index=True
    )
    model_id: Mapped[str] = mapped_column(String(100))
    model_version: Mapped[str] = mapped_column(String(50), default="v1")
    dimensions: Mapped[int] = mapped_column(Integer, default=768)
    embedding_data: Mapped[list[float]] = mapped_column(
        JSON().with_variant(vector_type, "postgresql")
    )
    content_hash: Mapped[str] = mapped_column(String(64))


class AssistantConversation(Base):
    """Local assistant conversation thread."""

    __tablename__ = "assistant_conversations"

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
    title: Mapped[str] = mapped_column(String(255), default="New Conversation")

    # Relationships
    messages: Mapped[list["AssistantMessage"]] = relationship(
        "AssistantMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AssistantMessage.created_at",
    )


class AssistantMessage(Base):
    """Individual message in an assistant conversation."""

    __tablename__ = "assistant_messages"

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("assistant_conversations.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(20))  # user, assistant, system
    content: Mapped[str] = mapped_column(Text)
    model_identifier: Mapped[str | None] = mapped_column(String(100), nullable=True)
    source_refs: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), default=list
    )

    # Relationships
    conversation: Mapped[AssistantConversation] = relationship(
        "AssistantConversation", back_populates="messages"
    )


class ModelRun(Base):
    """Redacted telemetry record of an AI inference invocation."""

    __tablename__ = "model_runs"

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
    task_type: Mapped[str] = mapped_column(String(50), index=True)
    provider: Mapped[str] = mapped_column(String(50))
    model_identifier: Mapped[str] = mapped_column(String(100))
    privacy_mode: Mapped[str] = mapped_column(String(50))  # local_only, cloud_allowed
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    validation_status: Mapped[str] = mapped_column(String(50), default="valid")
    safe_metadata: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), default=dict
    )
