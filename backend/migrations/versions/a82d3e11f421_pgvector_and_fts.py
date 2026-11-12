"""Add pgvector extension, vector embedding support, and full-text search index.

Revision ID: a82d3e11f421
Revises: e94a2d38f106
Create Date: 2026-11-10
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "a82d3e11f421"
down_revision: str | Sequence[str] | None = "e94a2d38f106"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        # 1. Enable pgvector extension
        op.execute(sa.text("CREATE EXTENSION IF NOT EXISTS vector"))

        # 2. Add Full-Text Search GIN index on emails
        op.execute(
            sa.text(
                "CREATE INDEX IF NOT EXISTS ix_emails_fts ON emails "
                "USING GIN (to_tsvector('english', "
                "coalesce(subject, '') || ' ' || "
                "coalesce(body_text, '') || ' ' || "
                "coalesce(from_name, '') || ' ' || "
                "coalesce(from_address, '')))"
            )
        )

        # 3. Add HNSW cosine index on email embeddings if table exists
        op.execute(
            sa.text(
                "DO $$ BEGIN "
                "IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'email_embeddings') THEN "
                "  BEGIN "
                "    ALTER TABLE email_embeddings ALTER COLUMN embedding_data TYPE vector(768) USING embedding_data::text::vector; "
                "  EXCEPTION WHEN OTHERS THEN NULL; "
                "  END; "
                "  CREATE INDEX IF NOT EXISTS ix_email_embeddings_hnsw ON email_embeddings USING hnsw (embedding_data vector_cosine_ops); "
                "END IF; "
                "END $$;"
            )
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(sa.text("DROP INDEX IF EXISTS ix_email_embeddings_hnsw"))
        op.execute(sa.text("DROP INDEX IF EXISTS ix_emails_fts"))

