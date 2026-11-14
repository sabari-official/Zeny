from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class ModelCapability:
    identifier: str
    provider: Literal["ollama", "openai", "anthropic", "gemini"]
    is_local: bool
    context_window: int
    supports_embeddings: bool
    supports_structured_json: bool
    recommended_hardware: str


# Pre-configured model registry tailored for local-first operations
MODEL_REGISTRY: dict[str, ModelCapability] = {
    # Recommended CPU-optimized models for Dell Latitude 7480 (2 cores, 16GB RAM)
    "llama3.2:1b": ModelCapability(
        identifier="llama3.2:1b",
        provider="ollama",
        is_local=True,
        context_window=8192,
        supports_embeddings=False,
        supports_structured_json=True,
        recommended_hardware="Ultra-fast CPU inference (< 1.5GB RAM)",
    ),
    "qwen2.5:1.5b": ModelCapability(
        identifier="qwen2.5:1.5b",
        provider="ollama",
        is_local=True,
        context_window=8192,
        supports_embeddings=False,
        supports_structured_json=True,
        recommended_hardware="Fast CPU inference (~ 1.8GB RAM)",
    ),
    "nomic-embed-text": ModelCapability(
        identifier="nomic-embed-text",
        provider="ollama",
        is_local=True,
        context_window=2048,
        supports_embeddings=True,
        supports_structured_json=False,
        recommended_hardware="Fast embedding generation (~ 280MB RAM)",
    ),
    # High-Performance Cloud Models (Activated under Option 2: cloud_allowed)
    "gemini-flash-latest": ModelCapability(
        identifier="gemini-flash-latest",
        provider="gemini",
        is_local=False,
        context_window=1048576,
        supports_embeddings=False,
        supports_structured_json=True,
        recommended_hardware="Cloud hosted (Google AI Studio free tier, ultra-fast)",
    ),
    "gemini-flash-lite-latest": ModelCapability(
        identifier="gemini-flash-lite-latest",
        provider="gemini",
        is_local=False,
        context_window=1048576,
        supports_embeddings=False,
        supports_structured_json=True,
        recommended_hardware="Cloud hosted (Google AI Studio free tier, high throughput)",
    ),
    "gemini-2.5-flash": ModelCapability(
        identifier="gemini-2.5-flash",
        provider="gemini",
        is_local=False,
        context_window=1048576,
        supports_embeddings=False,
        supports_structured_json=True,
        recommended_hardware="Cloud hosted (Google AI Studio free tier, ultra-fast)",
    ),
    "gemini-1.5-flash": ModelCapability(
        identifier="gemini-1.5-flash",
        provider="gemini",
        is_local=False,
        context_window=1048576,
        supports_embeddings=False,
        supports_structured_json=True,
        recommended_hardware="Cloud hosted (Requires explicit user opt-in)",
    ),
}


def get_model_capability(identifier: str) -> ModelCapability | None:
    """Retrieves capability specifications for a requested model."""
    return MODEL_REGISTRY.get(identifier)


def list_registered_models(local_only: bool = True) -> list[ModelCapability]:
    """Returns all models eligible under the current privacy policy."""
    if local_only:
        return [m for m in MODEL_REGISTRY.values() if m.is_local]
    return list(MODEL_REGISTRY.values())
