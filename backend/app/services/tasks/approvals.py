import hashlib
import json
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import AppError
from backend.app.models.audit import AuditEvent
from backend.app.models.tasks import ActionApproval

logger = logging.getLogger("gmail_agent.approvals")


def compute_payload_hash(payload: dict[str, Any]) -> str:
    """Compute deterministic SHA-256 hash of canonicalized JSON payload."""
    canonical_json = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()


class ActionApprovalEngine:
    """Production approval engine implementing FR-ACT-001 & FR-ACT-002:

    - Gmail mutations are disabled by default.
    - If proposals are staged, exact-target/payload SHA-256 hashing, expiration,
      single-use consumption, and full audit logging are strictly enforced.
    """

    def __init__(self, session: AsyncSession):
        self.session = session

    async def stage_proposal(
        self,
        *,
        user_id: uuid.UUID,
        gmail_account_id: uuid.UUID,
        action_type: str,
        target_reference: str,
        payload: dict[str, Any],
        expires_at: datetime,
    ) -> ActionApproval:
        """Create a pending proposal requiring user confirmation.

        Does NOT execute any mutation.
        """
        payload_hash = compute_payload_hash(payload)

        approval = ActionApproval(
            user_id=user_id,
            gmail_account_id=gmail_account_id,
            action_type=action_type,
            target_reference=target_reference,
            payload_hash=payload_hash,
            expires_at=expires_at,
            status="pending",
        )
        self.session.add(approval)
        await self.session.flush()

        audit = AuditEvent(
            profile_id=settings.local_profile_id,
            actor=str(user_id),
            action="ACTION_PROPOSAL_STAGED",
            target_type="action_approval",
            target_id=str(approval.id),
            result="success",
            request_id="internal",
            safe_metadata={
                "action_type": action_type,
                "target_reference": target_reference,
                "payload_hash": payload_hash,
            },
        )
        self.session.add(audit)
        await self.session.commit()
        await self.session.refresh(approval)

        logger.info(
            "Action proposal staged",
            extra={
                "approval_id": str(approval.id),
                "action_type": action_type,
                "payload_hash": payload_hash,
            },
        )
        return approval

    async def approve_proposal(
        self,
        *,
        user_id: uuid.UUID,
        approval_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> ActionApproval:
        """Explicit user approval step.

        Verifies that payload hash matches exactly, not expired, and still pending.
        """
        stmt = select(ActionApproval).where(ActionApproval.id == approval_id, ActionApproval.user_id == user_id)
        res = await self.session.execute(stmt)
        approval = res.scalar_one_or_none()
        if not approval:
            raise AppError("APPROVAL_NOT_FOUND", "Approval request not found.", status_code=404)

        if approval.status != "pending":
            raise AppError(
                "INVALID_APPROVAL_STATE",
                f"Cannot approve proposal with status '{approval.status}'.",
                status_code=409,
            )

        now = datetime.now(UTC)
        expires_at = approval.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=UTC)

        if expires_at <= now:
            approval.status = "expired"
            await self.session.commit()
            raise AppError("APPROVAL_EXPIRED", "Approval request has expired.", status_code=400)

        # Cryptographic payload verification
        expected_hash = compute_payload_hash(payload)
        if approval.payload_hash != expected_hash:
            raise AppError(
                "PAYLOAD_HASH_MISMATCH",
                "Supplied execution payload does not match the staged proposal hash.",
                status_code=400,
            )

        approval.status = "approved"
        approval.approved_at = now

        audit = AuditEvent(
            profile_id=settings.local_profile_id,
            actor=str(user_id),
            action="ACTION_PROPOSAL_APPROVED",
            target_type="action_approval",
            target_id=str(approval.id),
            result="success",
            request_id="internal",
            safe_metadata={"action_type": approval.action_type, "payload_hash": expected_hash},
        )
        self.session.add(audit)
        await self.session.commit()
        await self.session.refresh(approval)
        return approval

    async def consume_approval(
        self,
        *,
        user_id: uuid.UUID,
        approval_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> ActionApproval:
        """Single-use consumption for an approved action.

        FR-ACT-001 enforces: Gmail mutations disabled by default.
        FR-ACT-002 enforces: Single-use, exact payload hash match, non-expired.
        """
        stmt = select(ActionApproval).where(ActionApproval.id == approval_id, ActionApproval.user_id == user_id)
        res = await self.session.execute(stmt)
        approval = res.scalar_one_or_none()
        if not approval:
            raise AppError("APPROVAL_NOT_FOUND", "Approval request not found.", status_code=404)

        if approval.status != "approved":
            raise AppError(
                "INVALID_APPROVAL_STATE",
                f"Cannot execute proposal with status '{approval.status}' (must be 'approved').",
                status_code=409,
            )

        now = datetime.now(UTC)
        expires_at = approval.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=UTC)

        if expires_at <= now:
            approval.status = "expired"
            await self.session.commit()
            raise AppError("APPROVAL_EXPIRED", "Approval request has expired.", status_code=400)

        expected_hash = compute_payload_hash(payload)
        if approval.payload_hash != expected_hash:
            raise AppError(
                "PAYLOAD_HASH_MISMATCH",
                "Execution payload hash differs from approved payload hash.",
                status_code=400,
            )

        # Compare-and-set consumption prevents concurrent requests from replaying
        # one approval, including on SQLite where SELECT FOR UPDATE is ignored.
        consume_stmt = (
            update(ActionApproval)
            .where(
                ActionApproval.id == approval_id,
                ActionApproval.user_id == user_id,
                ActionApproval.status == "approved",
                ActionApproval.payload_hash == expected_hash,
                ActionApproval.expires_at > now,
            )
            .values(status="consumed", consumed_at=now)
        )
        consume_result = await self.session.execute(consume_stmt.execution_options(synchronize_session=False))
        if consume_result.rowcount != 1:
            await self.session.rollback()
            raise AppError(
                "INVALID_APPROVAL_STATE",
                "Approval has expired, changed, or has already been used.",
                status_code=409,
            )

        audit = AuditEvent(
            profile_id=settings.local_profile_id,
            actor=str(user_id),
            action="ACTION_PROPOSAL_CONSUMED",
            target_type="action_approval",
            target_id=str(approval.id),
            result="success",
            request_id="internal",
            safe_metadata={
                "action_type": approval.action_type,
                "target_reference": approval.target_reference,
            },
        )
        self.session.add(audit)
        await self.session.commit()
        await self.session.refresh(approval)
        return approval
