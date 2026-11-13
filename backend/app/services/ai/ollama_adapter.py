
import httpx

from backend.app.core.errors import AppError
from backend.app.observability.logging import get_logger

logger = get_logger("services.ai.ollama")


class OllamaService:
    """Interface to local Ollama inference daemon."""

    @staticmethod
    async def check_reachability(base_url: str = "http://127.0.0.1:11434") -> bool:
        """
        Lightweight health check: probes /api/version only.
        Never runs model inference as a health check.
        """
        try:
            async with httpx.AsyncClient(timeout=1.5) as client:
                res = await client.get(f"{base_url}/api/version")
                return res.status_code == 200
        except Exception:
            return False

    @staticmethod
    async def list_installed_models(base_url: str = "http://127.0.0.1:11434") -> list[str]:
        """Lists locally downloaded Ollama models."""
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                res = await client.get(f"{base_url}/api/tags")
                if res.status_code == 200:
                    models = res.json().get("models", [])
                    return [m.get("name", "") for m in models if "name" in m]
        except Exception as e:
            logger.warning("ollama_list_models_failed", error=str(e))
        return []

    @staticmethod
    async def generate_chat(
        messages: list[dict[str, str]],
        model: str = "llama3.2:1b",
        base_url: str = "http://127.0.0.1:11434",
    ) -> str:
        """Invokes local Ollama chat completion."""
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                res = await client.post(
                    f"{base_url}/api/chat",
                    json={
                        "model": model,
                        "messages": messages,
                        "stream": False,
                    },
                )
                if res.status_code == 200:
                    msg = res.json().get("message", {})
                    content: str = msg.get("content", "")
                    return content
                raise AppError(
                    "OLLAMA_ERROR",
                    f"Ollama returned HTTP {res.status_code}",
                )
        except httpx.ConnectError as e:
            raise AppError(
                "OLLAMA_UNREACHABLE",
                "Local Ollama service is not running. Please start Ollama or check settings.",
            ) from e
        except Exception as e:
            if isinstance(e, AppError):
                raise
            raise AppError("OLLAMA_CALL_FAILED", f"Local model execution failed: {e}") from e

    @staticmethod
    async def generate_embedding(
        text: str,
        model: str = "nomic-embed-text",
        base_url: str = "http://127.0.0.1:11434",
    ) -> list[float]:
        """Generates semantic vector embeddings locally."""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                res = await client.post(
                    f"{base_url}/api/embeddings",
                    json={"model": model, "prompt": text},
                )
                if res.status_code == 200:
                    embedding: list[float] = res.json().get("embedding", [])
                    return embedding
                raise AppError("OLLAMA_EMBED_ERROR", f"Ollama returned HTTP {res.status_code}")
        except Exception as e:
            raise AppError("OLLAMA_EMBED_FAILED", f"Embedding generation failed: {e}") from e
