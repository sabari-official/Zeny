"""Persistent per-feature model choices for this local Zeny profile."""

import json
import os
import re
from pathlib import Path
from typing import TypedDict

from backend.app.core.config import settings


class ModelAssignments(TypedDict):
    assistant_model: str
    writing_model: str
    email_summary_model: str
    embedding_model: str


def _defaults() -> ModelAssignments:
    return {
        "assistant_model": settings.ollama_chat_model,
        "writing_model": settings.ollama_chat_model,
        "email_summary_model": settings.ollama_chat_model,
        "embedding_model": settings.ollama_embedding_model,
    }


def _assignments_path() -> Path:
    return settings.app_data_dir / "model-assignments.json"


def get_model_assignments() -> ModelAssignments:
    defaults = _defaults()
    try:
        stored = json.loads(_assignments_path().read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, TypeError):
        return defaults
    if not isinstance(stored, dict):
        return defaults
    for key in defaults:
        value = stored.get(key)
        if isinstance(value, str) and value.strip():
            defaults[key] = value.strip()
    from backend.app.services.ai.capability_registry import get_model_capability

    for key, value in list(defaults.items()):
        capability = get_model_capability(value)
        needs_embeddings = key == "embedding_model"
        must_be_local = (
            needs_embeddings
            or key == "email_summary_model"
            or settings.ai_privacy_mode == "local_only"
            or not settings.gemini_api_key
        )
        if (
            capability is None
            or capability.supports_embeddings != needs_embeddings
            or (must_be_local and not capability.is_local)
        ):
            defaults[key] = _defaults()[key]
    return defaults


def save_model_assignments(assignments: ModelAssignments) -> ModelAssignments:
    path = _assignments_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_suffix(f".tmp-{os.getpid()}")
    temporary_path.write_text(json.dumps(assignments, indent=2), encoding="utf-8")
    temporary_path.replace(path)
    return assignments


DEFAULT_CLOUD_MODEL = "gemini-2.5-flash"


def get_assigned_model(key: str) -> str:
    if key not in _defaults():
        raise KeyError(key)
    return get_model_assignments()[key]  # type: ignore[literal-required]


def resolve_feature_model(
    assignment_key: str,
    *,
    requested_model: str | None,
    privacy_mode: str,
) -> str:
    """Resolve the model for a feature, using Gemini when online mode is requested over a local default."""
    if requested_model:
        return requested_model
    assigned = get_assigned_model(assignment_key)
    if privacy_mode == "cloud_allowed" and settings.ai_privacy_mode == "cloud_allowed":
        from backend.app.services.ai.capability_registry import get_model_capability

        capability = get_model_capability(assigned)
        if capability is None or capability.is_local:
            return DEFAULT_CLOUD_MODEL
    return assigned


def validate_model_assignment(model_id: str, *, needs_embeddings: bool, local_only: bool = False) -> bool:
    """Validate a choice against the registered models and current privacy mode."""
    from backend.app.services.ai.capability_registry import get_model_capability

    if len(model_id) > 100 or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]*", model_id):
        return False
    capability = get_model_capability(model_id)
    if capability is None or capability.supports_embeddings != needs_embeddings:
        return False
    if (
        local_only or settings.ai_privacy_mode != "cloud_allowed" or not settings.gemini_api_key
    ) and not capability.is_local:
        return False
    return True
