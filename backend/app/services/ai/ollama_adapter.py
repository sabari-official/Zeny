
import asyncio
import os
from pathlib import Path
import shutil
import subprocess
import httpx

from backend.app.core.errors import AppError
from backend.app.observability.logging import get_logger

logger = get_logger("services.ai.ollama")


class OllamaService:
    """Interface to local Ollama inference daemon with self-healing background startup."""

    _is_starting: bool = False

    @staticmethod
    def _find_ollama_binary() -> str | None:
        """Locates the Ollama executable on the host system."""
        candidates = [
            r"D:\Ollama\app\ollama.exe",
            r"C:\Program Files\Ollama\ollama.exe",
        ]
        local_app_data = os.environ.get("LOCALAPPDATA")
        if local_app_data:
            candidates.append(os.path.join(local_app_data, "Programs", "Ollama", "ollama.exe"))

        for c in candidates:
            if os.path.exists(c):
                return c
        return shutil.which("ollama")

    @staticmethod
    def _find_models_directory() -> str | None:
        """Locates custom or default models directory."""
        candidates = [
            r"D:\Ollama\user-data\models",
            r"D:\Ollama\models",
        ]
        for c in candidates:
            if os.path.exists(c):
                return c
        return None

    @classmethod
    async def ensure_ollama_running(cls, base_url: str = "http://127.0.0.1:11434") -> bool:
        """Checks reachability; if offline, auto-spawns Ollama serve in background."""
        if await cls.check_reachability(base_url):
            return True

        if cls._is_starting:
            # Another coroutine is already starting it; wait briefly
            for _ in range(10):
                await asyncio.sleep(0.5)
                if await cls.check_reachability(base_url):
                    return True
            return False

        ollama_bin = cls._find_ollama_binary()
        if not ollama_bin:
            logger.warning("ollama_binary_not_found")
            return False

        cls._is_starting = True
        try:
            env = os.environ.copy()
            models_dir = cls._find_models_directory()
            if models_dir:
                env["OLLAMA_MODELS"] = models_dir

            logger.info("ollama_auto_starting", binary=ollama_bin, models_dir=models_dir)

            creationflags = 0
            if os.name == "nt":
                # DETACHED_PROCESS (0x00000008) | CREATE_NEW_PROCESS_GROUP (0x00000200)
                creationflags = 0x00000008 | 0x00000200

            subprocess.Popen(
                [ollama_bin, "serve"],
                env=env,
                creationflags=creationflags,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )

            # Wait up to 6 seconds for Ollama to become responsive
            for _ in range(12):
                await asyncio.sleep(0.5)
                if await cls.check_reachability(base_url):
                    logger.info("ollama_auto_start_successful")
                    return True

            logger.warning("ollama_auto_start_timed_out")
            return False
        except Exception as e:
            logger.warning("ollama_auto_start_failed", error=str(e))
            return False
        finally:
            cls._is_starting = False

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

    @classmethod
    async def list_installed_models(cls, base_url: str = "http://127.0.0.1:11434") -> list[str]:
        """Lists locally downloaded Ollama models, auto-starting service if necessary."""
        if not await cls.check_reachability(base_url):
            await cls.ensure_ollama_running(base_url)

        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                res = await client.get(f"{base_url}/api/tags")
                if res.status_code == 200:
                    models = res.json().get("models", [])
                    return [m.get("name", "") for m in models if "name" in m]
        except Exception as e:
            logger.warning("ollama_list_models_failed", error=str(e))
        return []

    @classmethod
    async def generate_chat(
        cls,
        messages: list[dict[str, str]],
        model: str = "llama3.2:1b",
        base_url: str = "http://127.0.0.1:11434",
    ) -> str:
        """Invokes local Ollama chat completion, auto-starting if offline."""
        if not await cls.check_reachability(base_url):
            await cls.ensure_ollama_running(base_url)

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

    @classmethod
    async def generate_embedding(
        cls,
        text: str,
        model: str = "nomic-embed-text",
        base_url: str = "http://127.0.0.1:11434",
    ) -> list[float]:
        """Generates semantic vector embeddings locally."""
        if not await cls.check_reachability(base_url):
            await cls.ensure_ollama_running(base_url)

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
