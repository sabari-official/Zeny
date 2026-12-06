"""
Database Migration & Environment Preflight Verification Script.
Checks:
1. Environment variables and DATABASE_URL presence.
2. PostgreSQL / SQLite connectivity.
3. Extension checks (pgvector on PostgreSQL).
4. Linear Alembic migration integrity.
"""

import sys
from pathlib import Path

# Add project root to sys.path
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT_DIR))

from alembic.config import Config  # noqa: E402
from alembic.script import ScriptDirectory  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402

from backend.app.core.config import settings  # noqa: E402


def verify_alembic_chain() -> tuple[bool, str]:
    """Verifies that Alembic migration revisions form a clean, linear chain to head."""
    alembic_ini_path = ROOT_DIR / "alembic.ini"
    if not alembic_ini_path.exists():
        return False, f"alembic.ini not found at {alembic_ini_path}"

    config = Config(str(alembic_ini_path))
    script = ScriptDirectory.from_config(config)
    heads = script.get_heads()
    if len(heads) != 1:
        return False, f"Branching detected in migrations! Heads found: {heads}"

    head_rev = heads[0]
    return True, f"Linear migration chain verified. Head revision: {head_rev}"


def verify_database_connection() -> tuple[bool, str]:
    """Tests synchronous database connectivity and verifies engine capabilities."""
    db_url = settings.database_url
    if not db_url:
        return False, "DATABASE_URL is not configured."

    # Convert async driver to sync driver for preflight script if needed
    sync_url = str(db_url).replace("postgresql+psycopg://", "postgresql://").replace("sqlite+aiosqlite://", "sqlite://")

    is_postgres = "postgresql" in sync_url

    try:
        connect_args = {}
        if is_postgres:
            connect_args["sslmode"] = "require"

        engine = create_engine(sync_url, connect_args=connect_args)
        with engine.connect() as conn:
            # 1. Ping
            res = conn.execute(text("SELECT 1")).scalar()
            if res != 1:
                return False, "Database ping returned unexpected response."

            # 2. Check pgvector extension on PostgreSQL
            if is_postgres:
                vector_check = conn.execute(
                    text("SELECT 1 FROM pg_extension WHERE extname = 'vector'")
                ).scalar()
                if not vector_check:
                    return (
                        True,
                        "Connected to PostgreSQL. The 'vector' extension is missing; "
                        "run migration a82d3e11f421.",
                    )
                return True, "Connected to PostgreSQL with pgvector extension enabled."
            else:
                return True, "Connected to SQLite test database."
    except Exception as exc:
        return False, f"Database connection failed: {type(exc).__name__}: {exc}"


def main() -> int:
    print("=" * 60)
    print("Gmail AI Agent - Database & Migration Preflight Verification")
    print("=" * 60)

    # 1. Check migrations
    print("\n[1/2] Checking Alembic migration chain...")
    chain_ok, chain_msg = verify_alembic_chain()
    print(f"Status: {'PASS' if chain_ok else 'FAIL'}")
    print(f"Detail: {chain_msg}")

    # 2. Check database connection
    print("\n[2/2] Checking Database connectivity...")
    conn_ok, conn_msg = verify_database_connection()
    print(f"Status: {'PASS' if conn_ok else 'FAIL'}")
    print(f"Detail: {conn_msg}")

    print("\n" + "=" * 60)
    if chain_ok and conn_ok:
        print("Preflight verification SUCCESSFUL.")
        return 0
    else:
        print("Preflight verification COMPLETED WITH WARNINGS/FAILURES.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
