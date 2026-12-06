"""
Zeny Security Audit Service
Provides structured, immutable persistence of security, sync, and lifecycle events
displayed transparently in the Zeny Brain Console Security & Access Log.
"""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.audit import AuditEvent
from backend.app.observability.logging import get_logger

logger = get_logger("zeny.audit")


async def record_audit_event(
    db: AsyncSession,
    action: str,
    target_type: str,
    target_id: str,
    result: str = "success",
    actor: str = "system",
    safe_metadata: dict[str, Any] | None = None,
    profile_id: uuid.UUID | None = None,
) -> AuditEvent | None:
    """
    Persists an immutable audit event into the local database for security observability.
    Ensures that access, sync, authentication, and diagnostic operations are logged.
    """
    try:
        event = AuditEvent(
            profile_id=profile_id or settings.local_profile_id,
            actor=actor,
            action=action,
            target_type=target_type,
            target_id=str(target_id),
            result=result,
            request_id=uuid.uuid4().hex[:16],
            safe_metadata=safe_metadata or {},
        )
        db.add(event)
        await db.commit()
        return event
    except Exception as exc:
        logger.warning(
            "audit_event_record_failed",
            extra={"action": action, "error": str(exc)},
        )
        return None
