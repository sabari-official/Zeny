import time
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import PolicyViolationError
from backend.app.models.ai import ModelRun
from backend.app.observability.logging import get_logger
from backend.app.services.ai.capability_registry import get_model_capability
from backend.app.services.ai.gemini_adapter import GeminiCloudAdapter
from backend.app.services.ai.ollama_adapter import OllamaService

logger = get_logger("services.ai.router")


class ModelRouter:
    """
    Enforces privacy policy and routes inference requests.
    Crucial: In local_only mode, blocks ALL outbound cloud requests fail-closed.
    """

    @staticmethod
    async def route_chat_query(
        user_id: uuid.UUID,
        messages: list[dict[str, str]],
        requested_model: str,
        task_type: str = "assistant_query",
        session: AsyncSession | None = None,
    ) -> str:
        capability = get_model_capability(requested_model)
        if capability is None:
            raise PolicyViolationError("Requested model is not registered or supported.")
        is_cloud_model = not capability.is_local

        # 1. Enforce local_only privacy policy
        if settings.ai_privacy_mode == "local_only" and is_cloud_model:
            raise PolicyViolationError(f"Cloud model '{requested_model}' is blocked by local-only privacy mode.")

        start_time = time.perf_counter()
        validation_status = "valid"
        prompt_tokens: int | None = None
        completion_tokens: int | None = None

        try:
            # 2. Inference Execution
            if not is_cloud_model:
                reply, prompt_tokens, completion_tokens = await OllamaService.generate_chat_with_usage(
                    messages=messages,
                    model=requested_model,
                    base_url=settings.ollama_base_url,
                )
            else:
                # Cloud dispatch to Gemini adapter
                reply = await GeminiCloudAdapter.generate_chat(
                    messages=messages,
                    model=requested_model,
                )

            latency_ms = int((time.perf_counter() - start_time) * 1000)

            # 3. Safe telemetry recording (no email bodies or secrets logged)
            if session:
                try:
                    run_record = ModelRun(
                        user_id=user_id,
                        task_type=task_type,
                        provider=capability.provider,
                        model_identifier=requested_model,
                        privacy_mode=settings.ai_privacy_mode,
                        latency_ms=latency_ms,
                        validation_status=validation_status,
                        safe_metadata={
                            "message_count": len(messages),
                            "prompt_tokens": prompt_tokens,
                            "completion_tokens": completion_tokens,
                            "total_tokens": (
                                prompt_tokens + completion_tokens
                                if prompt_tokens is not None and completion_tokens is not None
                                else None
                            ),
                        },
                    )
                    session.add(run_record)
                    await session.commit()
                except Exception as telemetry_error:
                    # Observability must not turn a successful model response into
                    # a user-visible inference failure. Roll back only telemetry.
                    await session.rollback()
                    logger.warning(
                        "model_telemetry_persist_failed",
                        error_type=type(telemetry_error).__name__,
                    )

            return reply

        except Exception as e:
            # ADR-013: Strictly NO silent fallback from local to cloud
            logger.error(
                "model_routing_error",
                model=requested_model,
                error_type=type(e).__name__,
            )
            raise
