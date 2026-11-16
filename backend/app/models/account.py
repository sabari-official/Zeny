import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from backend.app.core.config import settings
from backend.app.models.base import Base, UniversalUUID


class LocalProfile(Base):
    """Stable identity for one local desktop profile, independent of Gmail addresses."""

    __tablename__ = "local_profiles"

    display_name: Mapped[str] = mapped_column(String(100), default="Personal profile")
    accounts: Mapped[list["GmailAccount"]] = relationship("GmailAccount", back_populates="profile")


class AppUser(Base):
    """Local user account record."""

    __tablename__ = "app_users"

    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    full_name: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Relationships
    accounts: Mapped[list["GmailAccount"]] = relationship(
        "GmailAccount", back_populates="user", cascade="all, delete-orphan"
    )


class GmailAccount(Base):
    """Authorized Gmail account."""

    __tablename__ = "gmail_accounts"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("app_users.id", ondelete="CASCADE"), index=True
    )
    # Null is reserved for legacy accounts awaiting explicit OAuth re-linking.
    profile_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID,
        ForeignKey("local_profiles.id", ondelete="RESTRICT"),
        nullable=True,
        default=lambda: settings.local_profile_id,
        index=True,
    )
    email_address: Mapped[str] = mapped_column(String(255), index=True)
    provider: Mapped[str] = mapped_column(String(50), default="gmail")
    # active, disconnected, revoked
    status: Mapped[str] = mapped_column(String(50), default="active")
    granted_scopes: Mapped[list[str]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), default=list
    )
    disconnected_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Relationships
    user: Mapped[AppUser] = relationship("AppUser", back_populates="accounts")
    profile: Mapped[LocalProfile | None] = relationship("LocalProfile", back_populates="accounts")
    credential: Mapped["OAuthCredential | None"] = relationship(
        "OAuthCredential", back_populates="account", uselist=False, cascade="all, delete-orphan"
    )
    checkpoint: Mapped["SyncCheckpoint | None"] = relationship(
        "SyncCheckpoint", back_populates="account", uselist=False, cascade="all, delete-orphan"
    )


class OAuthCredential(Base):
    """Secure OAuth credentials stored backend-side with encryption."""

    __tablename__ = "oauth_credentials"

    gmail_account_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("gmail_accounts.id", ondelete="CASCADE"), unique=True, index=True
    )
    encrypted_refresh_token: Mapped[str] = mapped_column(Text)
    encrypted_access_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    access_token_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    encryption_key_version: Mapped[str] = mapped_column(String(50), default="v1")

    # Relationships
    account: Mapped[GmailAccount] = relationship("GmailAccount", back_populates="credential")


class SyncCheckpoint(Base):
    """Maintains incremental sync checkpoints per authorized account."""

    __tablename__ = "sync_checkpoints"

    gmail_account_id: Mapped[uuid.UUID] = mapped_column(
        UniversalUUID, ForeignKey("gmail_accounts.id", ondelete="CASCADE"), unique=True, index=True
    )
    history_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    oldest_page_token: Mapped[str | None] = mapped_column(String(255), nullable=True)
    last_successful_sync_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_error_code: Mapped[str | None] = mapped_column(String(100), nullable=True)

    # Relationships
    account: Mapped[GmailAccount] = relationship("GmailAccount", back_populates="checkpoint")
