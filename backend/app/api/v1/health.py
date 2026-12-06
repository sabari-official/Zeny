from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel

from backend.app.core.config import settings

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: str
    app_env: str


class ReadinessResponse(BaseModel):
    ready: bool
    database: str


@router.get("/health", response_model=HealthResponse)
async def check_health() -> HealthResponse:
    """Lightweight process liveness health check. Never enqueues work or external calls."""
    return HealthResponse(
        status="ok",
        app_env=settings.app_env,
    )


@router.get("/ready", response_model=ReadinessResponse)
async def check_readiness(request: Request, response: Response) -> ReadinessResponse:
    """Reports whether required local storage initialized successfully."""
    ready = bool(getattr(request.app.state, "database_ready", settings.app_env == "test"))
    if not ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse(ready=ready, database="ready" if ready else "unavailable")
