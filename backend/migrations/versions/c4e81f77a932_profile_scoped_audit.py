"""Add ownership to local audit records.

Revision ID: c4e81f77a932
Revises: b31c7d9e04a2
Create Date: 2026-11-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

import backend.app.models.base

revision: str = "c4e81f77a932"
down_revision: str | Sequence[str] | None = "b31c7d9e04a2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Legacy audit rows remain unassigned and are excluded from profile views.
    op.add_column(
        "audit_events",
        sa.Column(
            "profile_id",
            backend.app.models.base.UniversalUUID(length=36),
            nullable=True,
        ),
    )
    op.create_foreign_key(
        "fk_audit_events_profile_id_local_profiles",
        "audit_events",
        "local_profiles",
        ["profile_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_audit_events_profile_id", "audit_events", ["profile_id"])


def downgrade() -> None:
    op.drop_index("ix_audit_events_profile_id", table_name="audit_events")
    op.drop_constraint(
        "fk_audit_events_profile_id_local_profiles",
        "audit_events",
        type_="foreignkey",
    )
    op.drop_column("audit_events", "profile_id")
