import logging
import sys
from typing import Any, cast

import structlog
from structlog.types import EventDict

# Sensitive keys that must be redacted from all log events
SENSITIVE_KEYS = {
    "authorization",
    "password",
    "token",
    "session_token",
    "secret",
    "api_key",
    "access_token",
    "refresh_token",
    "encrypted_refresh_token",
    "email_body",
    "body_text",
    "body_html",
    "prompt",
}


def redact_sensitive_data(
    logger: Any,
    method_name: str,
    event_dict: EventDict,
) -> EventDict:
    """Recursively redacts sensitive keys from log output."""

    def _clean(val: Any) -> Any:
        if isinstance(val, dict):
            return {
                k: ("[REDACTED]" if k.lower() in SENSITIVE_KEYS else _clean(v))
                for k, v in val.items()
            }
        if isinstance(val, list):
            return [_clean(x) for x in val]
        return val

    cleaned: dict[str, Any] = _clean(dict(event_dict))
    event_dict.clear()
    event_dict.update(cleaned)
    return event_dict


def setup_logging(log_level: str = "INFO") -> None:
    """Configures structured logging with safe redaction."""
    logging.basicConfig(
        format="%(message)s",
        stream=sys.stdout,
        level=getattr(logging, log_level.upper(), logging.INFO),
    )

    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            cast(structlog.types.Processor, redact_sensitive_data),
            structlog.processors.JSONRenderer(),
        ],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )


def get_logger(name: str) -> structlog.stdlib.BoundLogger:
    """Returns a pre-configured structured logger."""
    return cast(structlog.stdlib.BoundLogger, structlog.get_logger(name))
