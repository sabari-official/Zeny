from fastapi import APIRouter
from pydantic import BaseModel

from backend.app.core.config import settings

router = APIRouter(tags=["System"])


class SystemStatusResponse(BaseModel):
    version: str
    app_env: str
    ai_privacy_mode: str
    local_only_enforced: bool
    ollama_endpoint: str
    chat_model: str
    embedding_model: str


@router.get("/system/status", response_model=SystemStatusResponse)
async def get_system_status() -> SystemStatusResponse:
    """
    Returns system and policy status safely.
    Zero processing side-effects: creates no jobs and calls no cloud models.
    """
    return SystemStatusResponse(
        version="0.1.0",
        app_env=settings.app_env,
        ai_privacy_mode=settings.ai_privacy_mode,
        local_only_enforced=settings.ai_privacy_mode == "local_only",
        ollama_endpoint=settings.ollama_base_url,
        chat_model=settings.ollama_chat_model,
        embedding_model=settings.ollama_embedding_model,
    )
