import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import PolicyViolationError
from backend.app.services.ai.model_router import ModelRouter
from backend.app.services.ai.ollama_adapter import OllamaService


@pytest.mark.asyncio
async def test_local_only_mode_strictly_blocks_cloud_models(
    db_session: AsyncSession,
) -> None:
    """
    Non-negotiable security test (ADR-006 / ADR-013):
    When AI_PRIVACY_MODE=local_only, any cloud model request MUST be blocked.
    """
    settings.ai_privacy_mode = "local_only"
    user_id = uuid.uuid4()

    with pytest.raises(PolicyViolationError) as exc_info:
        await ModelRouter.route_chat_query(
            user_id=user_id,
            messages=[{"role": "user", "content": "summarize"}],
            requested_model="gemini-1.5-flash",
            session=db_session,
        )

    assert "blocked by local-only privacy mode" in str(exc_info.value)


@pytest.mark.asyncio
async def test_unknown_model_is_rejected_before_any_provider_call(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    called = False

    async def unexpected_provider_call(**kwargs: object) -> str:
        nonlocal called
        called = True
        return "should not run"

    monkeypatch.setattr(
        "backend.app.services.ai.model_router.OllamaService.generate_chat",
        unexpected_provider_call,
    )

    with pytest.raises(PolicyViolationError, match="not registered or supported"):
        await ModelRouter.route_chat_query(
            user_id=uuid.uuid4(),
            messages=[{"role": "user", "content": "hello"}],
            requested_model="unregistered-model-name",
        )

    assert called is False


@pytest.mark.parametrize(
    "endpoint",
    [
        "https://ollama.example.com:11434",
        "http://192.168.1.20:11434",
        "http://localhost.evil.example:11434",
    ],
)
def test_ollama_rejects_nonlocal_endpoints(endpoint: str) -> None:
    with pytest.raises(PolicyViolationError, match="running on this device"):
        OllamaService._validate_local_endpoint(endpoint)


@pytest.mark.parametrize(
    "endpoint",
    ["http://127.0.0.1:11434", "http://localhost:11434", "http://[::1]:11434"],
)
def test_ollama_accepts_loopback_endpoints(endpoint: str) -> None:
    OllamaService._validate_local_endpoint(endpoint)


@pytest.mark.asyncio
async def test_models_api_filters_cloud_models_under_local_only(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """The models API only returns local models when local_only is enforced."""
    settings.ai_privacy_mode = "local_only"
    response = await client.get("/api/v1/models", headers=auth_headers)
    assert response.status_code == 200
    models = response.json()

    for m in models:
        assert m["is_local"] is True
        assert m["provider"] == "ollama"


@pytest.mark.asyncio
async def test_ollama_status_probes_endpoint_safely(
    client: AsyncClient,
    auth_headers: dict[str, str],
) -> None:
    """Probes status without executing inference or throwing unhandled errors."""
    response = await client.get("/api/v1/models/ollama/status", headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert "reachable" in data
    assert "endpoint" in data
    assert isinstance(data["installed_models"], list)
