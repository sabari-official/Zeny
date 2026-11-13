import asyncio
import json
import os
import sys
import uuid

# When running as a production Windows GUI application without a console window (console=False),
# standard streams might be detached unless piped. Safeguard against NoneType stream crashes.
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")
if sys.stdin is None:
    sys.stdin = open(os.devnull, "r", encoding="utf-8")

import uvicorn


def receive_private_startup_config() -> None:
    """Read per-launch settings from the Rust parent over the inherited stdin pipe."""
    if "--tauri-sidecar" not in sys.argv:
        return

    sys.argv.remove("--tauri-sidecar")
    try:
        config = json.loads(sys.stdin.readline())
        port = int(config["port"])
        secret = str(config["session_secret"])
        profile_id = str(uuid.UUID(str(config["profile_id"])))
    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        raise SystemExit("Invalid private startup handshake") from exc

    if not 1 <= port <= 65535 or len(secret) < 32:
        raise SystemExit("Invalid private startup handshake")

    os.environ["LOCAL_API_HOST"] = "127.0.0.1"
    os.environ["LOCAL_API_PORT"] = str(port)
    os.environ["LOCAL_API_SESSION_SECRET"] = secret
    os.environ["LOCAL_PROFILE_ID"] = profile_id
    os.environ["APP_ENV"] = os.environ.get("APP_ENV", "production")


receive_private_startup_config()

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

if __name__ == "__main__":
    from backend.app.core.config import settings
    from backend.app.main import app

    uvicorn.run(
        app,
        host=settings.local_api_host,
        port=settings.local_api_port,
        log_level=settings.app_log_level.lower(),
        access_log=False,
        loop="none" if sys.platform == "win32" else "auto",
    )
