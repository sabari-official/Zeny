from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.db.session import get_db
from backend.app.models.ai import ModelRun
from backend.app.services.ai.capability_registry import get_model_capability, list_registered_models
from backend.app.services.ai.model_assignments import (
    ModelAssignments,
    get_model_assignments,
    save_model_assignments,
    validate_model_assignment,
)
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
    installed: bool
    endpoint: str
    installed_models: list[str]


class ModelUsageItemResponse(BaseModel):
    model_identifier: str
    provider: str
    requests: int
    requests_with_counts: int
    prompt_tokens: int
    reply_tokens: int
    total_tokens: int


class ModelUsageResponse(BaseModel):
    days: int
    requests: int
    prompt_tokens: int
    reply_tokens: int
    total_tokens: int
    requests_with_counts: int
    by_model: list[ModelUsageItemResponse]


class ModelAssignmentsRequest(BaseModel):
    assistant_model: str
    writing_model: str
    email_summary_model: str
    embedding_model: str


@router.get("", response_model=list[ModelInfoResponse])
async def list_models() -> list[ModelInfoResponse]:
    """Returns all models eligible under the active privacy policy."""
    is_local_only = settings.ai_privacy_mode == "local_only"
    models = list_registered_models(local_only=is_local_only)
    models = [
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
    registered_ids = {model.identifier for model in models}
    if await OllamaService.check_reachability(settings.ollama_base_url):
        for identifier in await OllamaService.list_installed_models(settings.ollama_base_url):
            if identifier in registered_ids or identifier.endswith(":cloud"):
                continue
            capability = get_model_capability(identifier)
            if capability is None:
                continue
            models.append(ModelInfoResponse(
                identifier=identifier,
                provider="ollama",
                is_local=True,
                context_window=capability.context_window,
                supports_embeddings=capability.supports_embeddings,
                supports_structured_json=capability.supports_structured_json,
                recommended_hardware=capability.recommended_hardware,
            ))
    return models


@router.get("/assignments", response_model=ModelAssignmentsRequest)
async def read_model_assignments() -> ModelAssignments:
    """Return the saved model choice for each AI feature."""
    return get_model_assignments()


@router.put("/assignments", response_model=ModelAssignmentsRequest)
async def update_model_assignments(payload: ModelAssignmentsRequest) -> ModelAssignments:
    """Save model choices after checking task capability and privacy mode."""
    candidates = payload.model_dump()
    is_local_only = settings.ai_privacy_mode == "local_only"
    registered_ids = {model.identifier for model in list_registered_models(local_only=is_local_only)}
    dynamic_ids = {value for value in candidates.values() if value not in registered_ids}
    if dynamic_ids:
        reachable = await OllamaService.check_reachability(settings.ollama_base_url)
        installed_ids = set(await OllamaService.list_installed_models(settings.ollama_base_url)) if reachable else set()
        if not dynamic_ids.issubset(installed_ids):
            raise HTTPException(status_code=422, detail="Choose a model that is installed on this laptop.")
    for key in ("assistant_model", "writing_model"):
        if not validate_model_assignment(candidates[key], needs_embeddings=False):
            raise HTTPException(
                status_code=422,
                detail=f"{key} must use an available writing model allowed by your privacy settings.",
            )
    if not validate_model_assignment(candidates["email_summary_model"], needs_embeddings=False, local_only=True):
        raise HTTPException(
            status_code=422,
            detail=(
                "email_summary_model must use a local writing model because new mail summaries run in the background."
            ),
        )
    if not validate_model_assignment(candidates["embedding_model"], needs_embeddings=True):
        raise HTTPException(status_code=422, detail="embedding_model must use an available local search model.")
    return save_model_assignments(candidates)  # type: ignore[arg-type]


@router.get("/ollama/status", response_model=OllamaStatusResponse)
async def get_ollama_status() -> OllamaStatusResponse:
    """Probes local Ollama status and starts it quietly if installed but stopped."""
    installed_bin = OllamaService.is_installed()
    reachable = await OllamaService.check_reachability(settings.ollama_base_url)
    if not reachable and installed_bin:
        reachable = await OllamaService.ensure_ollama_running(settings.ollama_base_url)
    installed: list[str] = []
    if reachable:
        installed = await OllamaService.list_installed_models(settings.ollama_base_url)

    return OllamaStatusResponse(
        reachable=reachable,
        installed=reachable or installed_bin,
        endpoint=settings.ollama_base_url,
        installed_models=installed,
    )


@router.get("/usage", response_model=ModelUsageResponse)
async def get_model_usage(db: AsyncSession = Depends(get_db)) -> ModelUsageResponse:
    """Summarizes locally recorded model token counts for this profile."""
    since = datetime.now(UTC) - timedelta(days=30)
    result = await db.execute(
        select(ModelRun).where(
            ModelRun.profile_id == settings.local_profile_id,
            ModelRun.created_at >= since,
        )
    )
    runs = result.scalars().all()
    prompt_tokens = 0
    reply_tokens = 0
    counted = 0
    usage_by_model: dict[str, dict[str, int | str]] = {}
    for run in runs:
        model_usage = usage_by_model.setdefault(
            run.model_identifier,
            {
                "model_identifier": run.model_identifier,
                "provider": run.provider,
                "requests": 0,
                "requests_with_counts": 0,
                "prompt_tokens": 0,
                "reply_tokens": 0,
                "total_tokens": 0,
            },
        )
        model_usage["requests"] = int(model_usage["requests"]) + 1
        metadata = run.safe_metadata or {}
        prompt = metadata.get("prompt_tokens")
        reply = metadata.get("completion_tokens")
        if isinstance(prompt, int) and isinstance(reply, int):
            prompt_tokens += prompt
            reply_tokens += reply
            counted += 1
            model_usage["requests_with_counts"] = int(model_usage["requests_with_counts"]) + 1
            model_usage["prompt_tokens"] = int(model_usage["prompt_tokens"]) + prompt
            model_usage["reply_tokens"] = int(model_usage["reply_tokens"]) + reply
            model_usage["total_tokens"] = int(model_usage["total_tokens"]) + prompt + reply
    return ModelUsageResponse(
        days=30,
        requests=len(runs),
        prompt_tokens=prompt_tokens,
        reply_tokens=reply_tokens,
        total_tokens=prompt_tokens + reply_tokens,
        requests_with_counts=counted,
        by_model=[
            ModelUsageItemResponse(**item)
            for item in sorted(usage_by_model.values(), key=lambda item: str(item["model_identifier"]).casefold())
        ],
    )
