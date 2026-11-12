"""Add local profile ownership to assistant and model records.

Revision ID: e94a2d38f106
Revises: d72f301acb84
Create Date: 2026-11-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

import backend.app.models.base

revision: str = "e94a2d38f106"
down_revision: str | Sequence[str] | None = "d72f301acb84"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for table in ("assistant_conversations", "model_runs"):
        op.add_column(
            table,
            sa.Column(
                "profile_id",
                backend.app.models.base.UniversalUUID(length=36),
                nullable=True,
            ),
        )
        op.create_foreign_key(
            f"fk_{table}_profile_id_local_profiles",
            table,
            "local_profiles",
            ["profile_id"],
            ["id"],
            ondelete="SET NULL",
        )
        op.create_index(f"ix_{table}_profile_id", table, ["profile_id"])


def downgrade() -> None:
    for table in ("model_runs", "assistant_conversations"):
        op.drop_index(f"ix_{table}_profile_id", table_name=table)
        op.drop_constraint(
            f"fk_{table}_profile_id_local_profiles",
            table,
            type_="foreignkey",
        )
        op.drop_column(table, "profile_id")
