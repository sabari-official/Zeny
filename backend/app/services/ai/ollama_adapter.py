import asyncio
import ipaddress
import json
import os
import shutil
import subprocess
from urllib.parse import urlsplit

import httpx

from backend.app.core.errors import AppError, PolicyViolationError
from backend.app.observability.logging import get_logger

logger = get_logger("services.ai.ollama")

# Local model inference is shared by interactive and background features.
# Serialize calls and leave a core available for UI/system responsiveness.
_OLLAMA_INFERENCE_LIMIT = asyncio.Semaphore(1)
_OLLAMA_THREADS = max(1, (os.cpu_count() or 2) - 1)
_OLLAMA_OPTIONS = {
    "num_thread": _OLLAMA_THREADS,
    "num_ctx": 2048,
    "num_batch": 128,
    "num_predict": 200,
}


class OllamaService:
    """Interface to local Ollama inference daemon with self-healing background startup."""

    _is_starting: bool = False
    _interactive_waiters: int = 0

    @classmethod
    def is_busy(cls) -> bool:
        """Returns True when an Ollama inference call currently holds the semaphore."""
        return _OLLAMA_INFERENCE_LIMIT.locked()

    @classmethod
    def has_interactive_waiters(cls) -> bool:
        """Returns True when interactive chat/search/compose work is active or waiting."""
        return cls._interactive_waiters > 0

    @staticmethod
    def _validate_local_endpoint(base_url: str) -> None:
        """Fail closed if a local model endpoint could send private data off-device."""
        try:
            parsed = urlsplit(base_url)
            hostname = (parsed.hostname or "").rstrip(".").lower()
            is_loopback = hostname == "localhost" or ipaddress.ip_address(hostname).is_loopback
            if (
                parsed.scheme not in {"http", "https"}
                or not is_loopback
                or parsed.username is not None
                or parsed.password is not None
                or parsed.query
                or parsed.fragment
            ):
                raise ValueError("not a local endpoint")
            _ = parsed.port  # Validate malformed or out-of-range ports.
        except (ValueError, UnicodeError) as exc:
            raise PolicyViolationError("Local AI is restricted to an Ollama service running on this device.") from exc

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

    @classmethod
    def is_installed(cls) -> bool:
        """Reports whether the Ollama app can be found on this Windows account."""
        return cls._find_ollama_binary() is not None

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
                # CREATE_NO_WINDOW (0x08000000) | CREATE_NEW_PROCESS_GROUP (0x00000200)
                # Prevents Windows from popping up a console window for ollama/llama-server.
                creationflags = 0x08000000 | 0x00000200

            subprocess.Popen(
                [ollama_bin, "serve"],
                env=env,
                creationflags=creationflags,
                stdin=subprocess.DEVNULL,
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
        base_url = base_url.rstrip("/")
        OllamaService._validate_local_endpoint(base_url)
        try:
            async with httpx.AsyncClient(timeout=1.5) as client:
                res = await client.get(f"{base_url}/api/version")
                return res.status_code == 200
        except Exception:
            return False

    @classmethod
    async def list_installed_models(cls, base_url: str = "http://127.0.0.1:11434") -> list[str]:
        """Lists locally downloaded Ollama models, auto-starting service if necessary."""
        base_url = base_url.rstrip("/")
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
        priority: bool = True,
    ) -> str:
        """Invokes local Ollama chat completion, auto-starting if offline."""
        content, _, _ = await cls.generate_chat_with_usage(
            messages,
            model=model,
            base_url=base_url,
            priority=priority,
        )
        return content

    @classmethod
    async def generate_chat_with_usage(
        cls,
        messages: list[dict[str, str]],
        model: str = "llama3.2:1b",
        base_url: str = "http://127.0.0.1:11434",
        priority: bool = True,
    ) -> tuple[str, int | None, int | None]:
        """Runs local chat and returns token counts when Ollama provides them."""
        base_url = base_url.rstrip("/")
        if not await cls.check_reachability(base_url):
            await cls.ensure_ollama_running(base_url)

        if priority:
            cls._interactive_waiters += 1
        try:
            async with _OLLAMA_INFERENCE_LIMIT:
                # Stream chunks so canceling or timing out aborts Ollama's runner promptly.
                timeout = httpx.Timeout(connect=5.0, read=60.0, write=10.0, pool=5.0)
                async with httpx.AsyncClient(timeout=timeout) as client:
                    async with client.stream(
                        "POST",
                        f"{base_url}/api/chat",
                        json={
                            "model": model,
                            "messages": messages,
                            "stream": True,
                            "keep_alive": "5m",
                            "options": _OLLAMA_OPTIONS,
                        },
                    ) as res:
                        if res.status_code != 200:
                            raise AppError(
                                "OLLAMA_ERROR",
                                f"Ollama returned HTTP {res.status_code}",
                            )
                        chunks: list[str] = []
                        prompt_tokens: int | None = None
                        completion_tokens: int | None = None
                        async for line in res.aiter_lines():
                            if not line:
                                continue
                            try:
                                payload = json.loads(line)
                            except ValueError:
                                continue
                            msg = payload.get("message", {})
                            delta = msg.get("content", "")
                            if delta:
                                chunks.append(delta)
                            if payload.get("done"):
                                p_tok = payload.get("prompt_eval_count")
                                e_tok = payload.get("eval_count")
                                if isinstance(p_tok, int):
                                    prompt_tokens = p_tok
                                if isinstance(e_tok, int):
                                    completion_tokens = e_tok
                                break
                        return ("".join(chunks), prompt_tokens, completion_tokens)
        except httpx.ConnectError as e:
            raise AppError(
                "OLLAMA_UNREACHABLE",
                "Local Ollama service is not running. Please start Ollama or check settings.",
            ) from e
        except Exception as e:
            if isinstance(e, AppError):
                raise
            detail = f"{type(e).__name__}: {e}" if str(e) else type(e).__name__
            raise AppError("OLLAMA_CALL_FAILED", f"Local model execution failed ({detail})") from e
        finally:
            if priority:
                cls._interactive_waiters = max(0, cls._interactive_waiters - 1)

    @classmethod
    async def generate_embedding(
        cls,
        text: str,
        model: str = "nomic-embed-text",
        base_url: str = "http://127.0.0.1:11434",
        timeout: float = 15.0,
        skip_if_busy: bool = False,
    ) -> list[float]:
        """Generates semantic vector embeddings locally."""
        base_url = base_url.rstrip("/")
        if skip_if_busy and (_OLLAMA_INFERENCE_LIMIT.locked() or cls._interactive_waiters > 0):
            return []
        if not await cls.check_reachability(base_url):
            await cls.ensure_ollama_running(base_url)

        try:
            async with _OLLAMA_INFERENCE_LIMIT:
                async with httpx.AsyncClient(timeout=timeout) as client:
                    res = await client.post(
                        f"{base_url}/api/embeddings",
                        json={
                            "model": model,
                            "prompt": text,
                            "keep_alive": "5m",
                            "options": _OLLAMA_OPTIONS,
                        },
                    )
                if res.status_code == 200:
                    embedding: list[float] = res.json().get("embedding", [])
                    return embedding
                raise AppError("OLLAMA_EMBED_ERROR", f"Ollama returned HTTP {res.status_code}")
        except Exception as e:
            raise AppError("OLLAMA_EMBED_FAILED", f"Embedding generation failed: {e}") from e
