from fastapi import APIRouter
from pydantic import BaseModel

from backend.app.core.config import settings

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: str
    app_env: str


@router.get("/health", response_model=HealthResponse)
async def check_health() -> HealthResponse:
    """Lightweight process liveness health check. Never enqueues work or external calls."""
    return HealthResponse(
        status="ok",
        app_env=settings.app_env,
    )
