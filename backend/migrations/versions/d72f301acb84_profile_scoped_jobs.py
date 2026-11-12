"""Add local profile ownership to processing jobs.

Revision ID: d72f301acb84
Revises: c4e81f77a932
Create Date: 2026-11-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

import backend.app.models.base

revision: str = "d72f301acb84"
down_revision: str | Sequence[str] | None = "c4e81f77a932"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Existing jobs are left unassigned until an explicit reconciliation policy exists.
    op.add_column(
        "processing_jobs",
        sa.Column(
            "profile_id",
            backend.app.models.base.UniversalUUID(length=36),
            nullable=True,
        ),
    )
    op.create_foreign_key(
        "fk_processing_jobs_profile_id_local_profiles",
        "processing_jobs",
        "local_profiles",
        ["profile_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_processing_jobs_profile_id", "processing_jobs", ["profile_id"])


def downgrade() -> None:
    op.drop_index("ix_processing_jobs_profile_id", table_name="processing_jobs")
    op.drop_constraint(
        "fk_processing_jobs_profile_id_local_profiles",
        "processing_jobs",
        type_="foreignkey",
    )
    op.drop_column("processing_jobs", "profile_id")
