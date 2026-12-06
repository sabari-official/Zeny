import asyncio
import sys
from collections.abc import AsyncGenerator
from typing import Any

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from sqlalchemy import event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from backend.app.core.config import settings

# Format async connection string
db_url = settings.database_url
if db_url.startswith("postgresql://"):
    db_url = db_url.replace("postgresql://", "postgresql+psycopg://", 1)

# Ensure local data directory exists if using SQLite
if "sqlite" in db_url:
    settings.app_data_dir.mkdir(parents=True, exist_ok=True)
    connect_args = {"check_same_thread": False}
else:
    connect_args = {}
    database_url = make_url(db_url)
    hostname = (database_url.host or "").lower()
    if hostname.endswith(".supabase.co") or hostname.endswith(".pooler.supabase.com"):
        sslmode = database_url.query.get("sslmode")
        if sslmode and sslmode.lower() not in {"require", "verify-ca", "verify-full"}:
            raise ValueError("Supabase database connections must use TLS (sslmode=require or stronger).")
        connect_args["sslmode"] = sslmode or "require"

engine = create_async_engine(
    db_url,
    echo=False,
    future=True,
    connect_args=connect_args,
)

# Apply SQLite performance optimizations (WAL mode, normal synchronous, busy timeout)
if "sqlite" in db_url:

    @event.listens_for(engine.sync_engine, "connect")
    def set_sqlite_pragma(dbapi_connection: Any, connection_record: Any) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.close()


async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)
async_session_factory = async_session_maker


def is_sqlite() -> bool:
    """Returns True if the active database is SQLite."""
    return "sqlite" in settings.database_url.lower()


def is_postgres() -> bool:
    """Returns True if the active database is PostgreSQL."""
    return "postgres" in settings.database_url.lower()


async def init_db() -> None:
    """Ensures database tables, FTS5 virtual tables, and triggers are created on startup."""
    from sqlalchemy import text

    import backend.app.models  # noqa: F401 - loads all models
    from backend.app.models.base import Base

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

        # Self-healing column migrations for existing databases
        email_columns_sqlite = [
            ("ai_category", "VARCHAR(50)"),
            ("ai_subcategory", "VARCHAR(50)"),
            ("ai_priority", "VARCHAR(20)"),
            ("ai_intent", "VARCHAR(255)"),
            ("ai_summary", "TEXT"),
            ("is_urgent", "BOOLEAN DEFAULT 0"),
            ("needs_reply_soon", "BOOLEAN DEFAULT 0"),
            ("is_action_required", "BOOLEAN DEFAULT 0"),
            ("ai_enriched_at", "TIMESTAMP"),
            ("ai_confidence", "FLOAT"),
        ]
        email_columns_postgres = [
            ("ai_category", "VARCHAR(50)"),
            ("ai_subcategory", "VARCHAR(50)"),
            ("ai_priority", "VARCHAR(20)"),
            ("ai_intent", "VARCHAR(255)"),
            ("ai_summary", "TEXT"),
            ("is_urgent", "BOOLEAN DEFAULT FALSE"),
            ("needs_reply_soon", "BOOLEAN DEFAULT FALSE"),
            ("is_action_required", "BOOLEAN DEFAULT FALSE"),
            ("ai_enriched_at", "TIMESTAMPTZ"),
            ("ai_confidence", "FLOAT"),
        ]

        if "sqlite" in settings.database_url:
            table_check = await conn.execute(text("PRAGMA table_info(emails)"))
            existing_cols = {row[1] for row in table_check.fetchall()}
            if existing_cols:
                for col_name, col_type in email_columns_sqlite:
                    if col_name not in existing_cols:
                        await conn.execute(text(f"ALTER TABLE emails ADD COLUMN {col_name} {col_type}"))
        elif is_postgres():
            for col_name, col_type in email_columns_postgres:
                await conn.execute(text(f"ALTER TABLE emails ADD COLUMN IF NOT EXISTS {col_name} {col_type}"))

        # Initialize SQLite FTS5 Full-Text Search and auto-sync triggers
        if "sqlite" in settings.database_url:
            await conn.execute(
                text(
                    """
                    CREATE VIRTUAL TABLE IF NOT EXISTS emails_fts USING fts5(
                        email_id UNINDEXED,
                        subject,
                        body_text,
                        from_name,
                        from_address,
                        snippet,
                        tokenize='porter unicode61'
                    );
                    """
                )
            )

            # Trigger on Insert
            await conn.execute(
                text(
                    """
                    CREATE TRIGGER IF NOT EXISTS emails_ai AFTER INSERT ON emails
                    BEGIN
                        INSERT INTO emails_fts(
                            email_id, subject, body_text, from_name, from_address, snippet
                        )
                        VALUES (
                            new.id, new.subject, new.body_text, new.from_name, new.from_address,
                            new.snippet
                        );
                    END;
                    """
                )
            )

            # Trigger on Delete
            await conn.execute(
                text(
                    """
                    CREATE TRIGGER IF NOT EXISTS emails_ad AFTER DELETE ON emails
                    BEGIN
                        DELETE FROM emails_fts WHERE email_id = old.id;
                    END;
                    """
                )
            )

            # Trigger on Update
            await conn.execute(
                text(
                    """
                    CREATE TRIGGER IF NOT EXISTS emails_au AFTER UPDATE ON emails
                    BEGIN
                        DELETE FROM emails_fts WHERE email_id = old.id;
                        INSERT INTO emails_fts(
                            email_id, subject, body_text, from_name, from_address, snippet
                        )
                        VALUES (
                            new.id, new.subject, new.body_text, new.from_name, new.from_address,
                            new.snippet
                        );
                    END;
                    """
                )
            )

            # Backfill existing unindexed emails into FTS5
            await conn.execute(
                text(
                    """
                    INSERT INTO emails_fts(
                        email_id, subject, body_text, from_name, from_address, snippet
                    )
                    SELECT id, subject, body_text, from_name, from_address, snippet
                    FROM emails
                    WHERE id NOT IN (SELECT email_id FROM emails_fts);
                    """
                )
            )
        elif is_postgres():
            try:
                await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            except Exception:
                pass
            try:
                await conn.execute(
                    text(
                        """
                        CREATE INDEX IF NOT EXISTS ix_emails_fts ON emails 
                        USING GIN (to_tsvector('english', 
                            coalesce(subject, '') || ' ' || 
                            coalesce(body_text, '') || ' ' || 
                            coalesce(from_name, '') || ' ' || 
                            coalesce(from_address, '')));
                        """
                    )
                )
            except Exception:
                pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency that yields a managed transactional database session."""
    async with async_session_maker() as session:
        try:
            yield session
        finally:
            await session.close()
