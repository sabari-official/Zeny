import asyncio
import sys
from collections.abc import AsyncGenerator
from typing import Any

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from pathlib import Path
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.engine import make_url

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
        cursor.execute("PRAGMA busy_timeout=5000")
        cursor.close()

async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def init_db() -> None:
    """Ensures database tables, FTS5 virtual tables, and triggers are created on startup."""
    from backend.app.models.base import Base
    import backend.app.models  # noqa: F401 - loads all models
    from sqlalchemy import text

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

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
                        INSERT INTO emails_fts(email_id, subject, body_text, from_name, from_address, snippet)
                        VALUES (new.id, new.subject, new.body_text, new.from_name, new.from_address, new.snippet);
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
                        INSERT INTO emails_fts(email_id, subject, body_text, from_name, from_address, snippet)
                        VALUES (new.id, new.subject, new.body_text, new.from_name, new.from_address, new.snippet);
                    END;
                    """
                )
            )

            # Backfill existing unindexed emails into FTS5
            await conn.execute(
                text(
                    """
                    INSERT INTO emails_fts(email_id, subject, body_text, from_name, from_address, snippet)
                    SELECT id, subject, body_text, from_name, from_address, snippet
                    FROM emails
                    WHERE id NOT IN (SELECT email_id FROM emails_fts);
                    """
                )
            )


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency that yields a managed transactional database session."""
    async with async_session_maker() as session:
        try:
            yield session
        finally:
            await session.close()
