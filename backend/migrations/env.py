import asyncio
import sys
from logging.config import fileConfig

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
from sqlalchemy import pool
from sqlalchemy.engine import make_url
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config
from alembic import context
from backend.app.core.config import settings
from backend.app.models import Base

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Set dynamic target database URL from application settings
# ConfigParser treats '%' as interpolation syntax. Connection URLs may contain
# percent-encoded reserved characters in passwords, so escape for this config
# layer while preserving the URL value seen by SQLAlchemy.
config.set_main_option("sqlalchemy.url", settings.database_url.replace("%", "%%"))

# Model metadata for autogenerate support
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Run migrations in 'online' mode with async engine."""
    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
        connect_args=_migration_connect_args(config.get_main_option("sqlalchemy.url")),
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def _migration_connect_args(database_url: str) -> dict[str, str]:
    """Require TLS for Supabase migrations, matching the application engine."""
    url = make_url(database_url)
    hostname = (url.host or "").lower()
    if hostname.endswith(".supabase.co") or hostname.endswith(".pooler.supabase.com"):
        sslmode = url.query.get("sslmode")
        if sslmode and sslmode.lower() not in {"require", "verify-ca", "verify-full"}:
            raise ValueError("Supabase migrations require TLS (sslmode=require or stronger).")
        return {"sslmode": sslmode or "require"}
    return {}


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
