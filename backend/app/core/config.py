import os
import secrets
import uuid
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def resolve_oauth_client_config_path() -> Path | None:
    """Discovers and resolves the built-in or configured OAuth client secret file dynamically."""
    raw_env = os.getenv("GOOGLE_OAUTH_CLIENT_CONFIG_PATH")
    if raw_env and raw_env.strip():
        p = Path(raw_env.strip()).resolve()
        if p.exists() and p.is_file():
            return p

    repo_root = Path(__file__).resolve().parent.parent.parent.parent
    candidate_dirs = [
        Path.cwd(),
        repo_root,
        Path.home() / "AppData" / "Roaming" / "com.santhosh.zeny",
        Path.home() / "AppData" / "Roaming" / "Zeny",
        Path.home() / "AppData" / "Roaming" / "com.zeny.desktop",
        Path("./data").resolve(),
    ]

    # Look for client_secret*.json or google_oauth_client.json
    for candidate_dir in candidate_dirs:
        if not candidate_dir.exists():
            continue
        direct_file = candidate_dir / "google_oauth_client.json"
        if direct_file.is_file():
            return direct_file.resolve()
        for match in candidate_dir.glob("client_secret*.json"):
            if match.is_file():
                return match.resolve()

    return None


def resolve_local_profile_id() -> uuid.UUID:
    """Discovers and resolves the stable local profile identity."""
    raw_env = os.getenv("LOCAL_PROFILE_ID")
    if raw_env and raw_env.strip():
        try:
            return uuid.UUID(raw_env.strip())
        except ValueError:
            pass

    candidate_paths = [
        Path("./data/local-profile-id").resolve(),
        Path.home() / "AppData" / "Roaming" / "com.santhosh.zeny" / "local-profile-id",
        Path.home() / "AppData" / "Roaming" / "com.santhosh.gmailaiagent" / "local-profile-id",
        Path.home() / "AppData" / "Roaming" / "Zeny" / "local-profile-id",
    ]
    for p in candidate_paths:
        if p.exists() and p.is_file():
            try:
                val = p.read_text(encoding="utf-8").strip()
                if val:
                    return uuid.UUID(val)
            except Exception:
                pass

    return uuid.UUID("eb180c01-2f7f-4c94-a0b5-aac4237b4677")


class Settings(BaseSettings):
    """Application settings with strict defaults and environment variable support."""

    model_config = SettingsConfigDict(
        env_file=[
            ".env",
            str(Path.home() / "AppData" / "Roaming" / "com.santhosh.zeny" / ".env"),
            str(Path.home() / "AppData" / "Roaming" / "Zeny" / ".env"),
            str(Path.home() / "AppData" / "Roaming" / "com.zeny.desktop" / ".env"),
            str(Path(__file__).resolve().parent.parent.parent.parent / ".env"),
        ],
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Core Application Settings
    app_env: Literal["development", "test", "production"] = "development"
    app_log_level: str = "INFO"
    app_data_dir: Path = Field(
        default_factory=lambda: Path(
            os.getenv("APP_DATA_DIR") or (Path.home() / "AppData" / "Roaming" / "Zeny" if os.name == "nt" else "./data")
        )
    )

    # Local API Network & Loopback Security
    local_api_host: str = "127.0.0.1"
    local_api_port: int = 8765
    local_api_session_secret: str = Field(
        default_factory=lambda: os.getenv("LOCAL_API_SESSION_SECRET") or secrets.token_urlsafe(32)
    )
    # Stable local owner identity supplied by the desktop shell at sidecar startup.
    local_profile_id: uuid.UUID = Field(default_factory=resolve_local_profile_id)

    # Database
    # Local-first zero-latency storage via SQLite WAL mode, or explicit DATABASE_URL if configured.
    database_url: str = Field(
        default_factory=lambda: os.getenv(
            "DATABASE_URL",
            "sqlite+aiosqlite:///./data/zeny_mailbox.db",
        )
    )

    # AI & Privacy Policy (Non-negotiable local_only default)
    ai_privacy_mode: Literal["local_only", "cloud_allowed"] = "local_only"
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_chat_model: str = "llama3.2:1b"
    ollama_embedding_model: str = "nomic-embed-text"

    # Optional Cloud API keys (strictly unused when ai_privacy_mode=local_only)
    openai_api_key: str | None = None
    anthropic_api_key: str | None = None
    gemini_api_key: str | None = None

    # Gmail OAuth
    # Integrated Gmail Desktop OAuth Client Configuration Path
    google_oauth_client_config_path: Path | None = Field(default_factory=resolve_oauth_client_config_path)
    token_encryption_key_reference: str | None = None


# Global singleton instance
settings = Settings()
