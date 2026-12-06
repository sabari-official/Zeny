import tempfile
from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from backend.app.core.config import settings
from backend.app.db.session import get_db
from backend.app.main import app
from backend.app.models.account import LocalProfile
from backend.app.models.base import Base

# Set test environment with isolated temp app_data_dir so production ./data is protected
settings.app_env = "test"
settings.ai_privacy_mode = "local_only"
settings.google_oauth_client_config_path = None
settings.app_data_dir = Path(tempfile.mkdtemp(prefix="zeny_test_data_"))

# Dedicated async SQLite in-memory test database
test_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:",
    connect_args={"check_same_thread": False},
)
TestSessionLocal = async_sessionmaker(
    test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {"X-Session-Token": settings.local_api_session_secret}


@pytest.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Provides a clean in-memory database with all tables created."""
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with TestSessionLocal() as profile_session:
        profile_session.add(LocalProfile(id=settings.local_profile_id))
        await profile_session.commit()

    async with TestSessionLocal() as session:
        yield session

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Provides an authenticated test client bound to the test database session."""

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testclient") as ac:
        yield ac

    app.dependency_overrides.clear()
