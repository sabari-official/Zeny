from fastapi import APIRouter
from pydantic import BaseModel

from backend.app.core.config import settings
from backend.app.services.ai.capability_registry import list_registered_models
from backend.app.services.ai.ollama_adapter import OllamaService

router = APIRouter(prefix="/models", tags=["Models"])


class ModelInfoResponse(BaseModel):
    identifier: str
    provider: str
    is_local: bool
    context_window: int
    supports_embeddings: bool
    supports_structured_json: bool
    recommended_hardware: str


class OllamaStatusResponse(BaseModel):
    reachable: bool
    endpoint: str
    installed_models: list[str]


@router.get("", response_model=list[ModelInfoResponse])
async def list_models() -> list[ModelInfoResponse]:
    """Returns all models eligible under the active privacy policy."""
    is_local_only = settings.ai_privacy_mode == "local_only"
    models = list_registered_models(local_only=is_local_only)
    return [
        ModelInfoResponse(
            identifier=m.identifier,
            provider=m.provider,
            is_local=m.is_local,
            context_window=m.context_window,
            supports_embeddings=m.supports_embeddings,
            supports_structured_json=m.supports_structured_json,
            recommended_hardware=m.recommended_hardware,
        )
        for m in models
    ]


@router.get("/ollama/status", response_model=OllamaStatusResponse)
async def get_ollama_status() -> OllamaStatusResponse:
    """Probes local Ollama status without running inference."""
    reachable = await OllamaService.check_reachability(settings.ollama_base_url)
    installed: list[str] = []
    if reachable:
        installed = await OllamaService.list_installed_models(settings.ollama_base_url)

    return OllamaStatusResponse(
        reachable=reachable,
        endpoint=settings.ollama_base_url,
        installed_models=installed,
    )
