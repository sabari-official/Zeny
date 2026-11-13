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
        model: str = "gemini-2.5-flash",
    ) -> str:
        """Invokes Gemini 2.5 Flash via official google-genai SDK."""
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

            client = genai.Client(api_key=api_key)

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
            from google.genai import types

            config = (
                types.GenerateContentConfig(system_instruction=system_instruction)
                if system_instruction
                else None
            )

            def _call_gemini() -> str:
                candidate_models = [model]
                if "gemini-2.5-flash" in model or "gemini-1.5-flash" in model or "gemini-2.0-flash" in model:
                    candidate_models = ["gemini-3.5-flash", "gemini-3.8-flash", "gemini-flash-latest", model]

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
                        if "404" in err_msg or "not_found" in err_msg or "503" in err_msg or "unavailable" in err_msg:
                            logger.info("gemini_model_fallback_next", attempted=cand, error=str(err)[:100])
                            continue
                        raise err
                if last_err:
                    raise last_err
                return ""

            return await asyncio.to_thread(_call_gemini)

        except Exception as e:
            logger.error("gemini_inference_failed", error=str(e))
            raise AppError(
                "GEMINI_INFERENCE_FAILED",
                f"Cloud inference failed: {e}",
                status_code=502,
            ) from e
