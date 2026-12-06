import asyncio
import os

from backend.app.core.config import settings
from backend.app.core.errors import AppError
from backend.app.observability.logging import get_logger

logger = get_logger("services.ai.gemini")


class GeminiCloudAdapter:
    """Production adapter for Google Gemini Cloud inference.

    Used when the user configures AI_PRIVACY_MODE="cloud_allowed" to offload
    heavy reasoning and long-context analysis from the local dual-core CPU.
    """

    @staticmethod
    async def generate_chat(
        messages: list[dict[str, str]],
        model: str = "gemini-flash-latest",
    ) -> str:
        """Invokes Gemini Flash via official google-genai SDK."""
        api_key = settings.gemini_api_key or os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise AppError(
                "GEMINI_API_KEY_MISSING",
                "Gemini API key is not configured. Please set GEMINI_API_KEY in .env.",
                status_code=400,
            )
        api_key = api_key.strip("\"' ")

        try:
            from google import genai
            from google.genai import types

            client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(timeout=20_000),
            )

            # Separate system instruction and user prompt
            system_instruction = None
            contents = []
            for msg in messages:
                if msg.get("role") == "system":
                    system_instruction = msg.get("content")
                else:
                    contents.append(msg.get("content", ""))

            full_prompt = "\n\n".join(contents)

            # Execute synchronously in a worker thread to keep the asyncio event loop responsive
            config = types.GenerateContentConfig(system_instruction=system_instruction) if system_instruction else None

            def _call_gemini() -> str:
                # Primary requested model with graceful fallback to active production flash models
                candidate_models = [model]
                for fallback in [
                    "gemini-flash-latest",
                    "gemini-flash-lite-latest",
                    "gemini-2.0-flash",
                    "gemini-1.5-flash",
                ]:
                    if fallback not in candidate_models:
                        candidate_models.append(fallback)

                last_err = None
                for cand in candidate_models:
                    try:
                        resp = client.models.generate_content(
                            model=cand,
                            contents=full_prompt,
                            config=config,
                        )
                        return str(resp.text or "").strip()
                    except Exception as err:
                        last_err = err
                        err_msg = str(err).lower()
                        # Do not retry other models when key permissions or billing fail
                        if "403" in err_msg or "permission_denied" in err_msg or "api_key_invalid" in err_msg:
                            raise err
                        # If model is not found or temporary service unavailable, try next candidate
                        if (
                            "404" in err_msg
                            or "not_found" in err_msg
                            or "503" in err_msg
                            or "429" in err_msg
                            or "resource_exhausted" in err_msg
                            or "quota" in err_msg
                        ):
                            logger.info("gemini_model_fallback_next", attempted=cand, error=str(err)[:100])
                            continue
                        raise err
                if last_err:
                    raise last_err
                return ""

            return await asyncio.to_thread(_call_gemini)

        except Exception as e:
            err_str = str(e)
            err_lower = err_str.lower()
            if (
                "403" in err_str
                or "permission_denied" in err_lower
                or "free tier is not available" in err_lower
                or "billing" in err_lower
            ):
                logger.warning("gemini_permission_denied", error=err_str[:250])
                raise AppError(
                    "GEMINI_PERMISSION_DENIED",
                    (
                        "Google Gemini rejected this API key (HTTP 403): free-tier access is not available for "
                        "this Google Cloud project. Enable billing in Google AI Studio or switch to 'On this laptop'."
                    ),
                    status_code=403,
                ) from e
            if "429" in err_str or "resource_exhausted" in err_lower or "quota" in err_lower:
                logger.warning(
                    "gemini_quota_exhausted",
                    message="Google Gemini free tier quota reached. Falling back to local/heuristic.",
                )
            else:
                logger.error("gemini_inference_failed", error=err_str[:250])
            raise AppError(
                "GEMINI_INFERENCE_FAILED",
                f"Cloud inference failed: {e}",
                status_code=429 if ("429" in err_str or "resource_exhausted" in err_lower) else 502,
            ) from e
