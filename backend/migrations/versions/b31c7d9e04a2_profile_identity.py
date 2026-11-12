"""Add stable desktop profile identity without auto-claiming legacy accounts.

Revision ID: b31c7d9e04a2
Revises: fde61ab6e67e
Create Date: 2026-11-10
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

import backend.app.models.base

revision: str = "b31c7d9e04a2"
down_revision: Union[str, Sequence[str], None] = "fde61ab6e67e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "local_profiles",
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("id", backend.app.models.base.UniversalUUID(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.add_column(
        "gmail_accounts",
        sa.Column("profile_id", backend.app.models.base.UniversalUUID(length=36), nullable=True),
    )
    op.create_foreign_key(
        "fk_gmail_accounts_profile_id_local_profiles",
        "gmail_accounts",
        "local_profiles",
        ["profile_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_gmail_accounts_profile_id", "gmail_accounts", ["profile_id"])


def downgrade() -> None:
    op.drop_index("ix_gmail_accounts_profile_id", table_name="gmail_accounts")
    op.drop_constraint(
        "fk_gmail_accounts_profile_id_local_profiles",
        "gmail_accounts",
        type_="foreignkey",
    )
    op.drop_column("gmail_accounts", "profile_id")
    op.drop_table("local_profiles")
