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

            # Non-blocking execution
            from google.genai import types

            config = (
                types.GenerateContentConfig(system_instruction=system_instruction)
                if system_instruction
                else None
            )

            response = client.models.generate_content(
                model=model,
                contents=full_prompt,
                config=config,
            )
            return str(response.text or "").strip()

        except Exception as e:
            logger.error("gemini_inference_failed", error=str(e))
            raise AppError(
                "GEMINI_INFERENCE_FAILED",
                f"Cloud inference failed: {e}",
                status_code=502,
            ) from e
