import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import NotFoundError, PolicyViolationError
from backend.app.db.session import get_db
from backend.app.models.account import GmailAccount
from backend.app.services.ai.capability_registry import get_model_capability
from backend.app.services.ai.model_assignments import resolve_feature_model
from backend.app.services.assistant.engine import AssistantEngine

router = APIRouter(prefix="/assistant", tags=["Assistant"])


class AssistantQueryContext(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["selected_email", "search_imported_emails"]
    account_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20)
    email_ids: list[uuid.UUID] = Field(default_factory=list, max_length=100)


class AssistantChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: str


class AssistantQueryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=12000)
    context: AssistantQueryContext
    history: list[AssistantChatMessage] = Field(default_factory=list)
    privacy_mode: Literal["local_only", "cloud_allowed"] = "local_only"
    model_identifier: str | None = Field(default=None, max_length=100)


class SourceReference(BaseModel):
    email_id: str
    thread_id: str
    account_id: str
    subject: str
    excerpt: str
    cited: bool = False


class AssistantActionProposal(BaseModel):
    id: str
    action_type: Literal["create_task", "draft_reply", "search_mailbox"]
    title: str
    payload: dict[str, Any]
    status: Literal["proposed", "executed"] = "proposed"


class AssistantQueryResponse(BaseModel):
    answer: str
    sources: list[SourceReference]
    model_identifier: str
    uncertainty_flag: bool
    actions: list[AssistantActionProposal] = Field(default_factory=list)


@router.post("/query", response_model=AssistantQueryResponse)
async def query_assistant(
    payload: AssistantQueryRequest,
    db: AsyncSession = Depends(get_db),
) -> AssistantQueryResponse:
    """
    Submits a query to the universal assistant with explicit context scoping.
    Enforces local_only policy independently of client parameters.
    """
    if settings.ai_privacy_mode == "local_only" and payload.privacy_mode == "cloud_allowed":
        raise PolicyViolationError("System is strictly configured in local_only mode. Cloud inference is disabled.")

    account_ids = list(dict.fromkeys(payload.context.account_ids))
    if not account_ids:
        raise PolicyViolationError("Select at least one connected account for this query.")
    if payload.context.mode == "selected_email" and len(payload.context.email_ids) != 1:
        raise PolicyViolationError("Selected email context requires exactly one email.")
    if payload.context.mode == "search_imported_emails" and payload.context.email_ids:
        raise PolicyViolationError("Email IDs are only accepted for selected email context.")

    accounts_result = await db.execute(
        select(GmailAccount).where(
            GmailAccount.id.in_(account_ids),
            GmailAccount.profile_id == settings.local_profile_id,
            GmailAccount.status == "active",
        )
    )
    accounts = accounts_result.scalars().all()
    if len(accounts) != len(set(account_ids)):
        raise NotFoundError("One or more selected accounts are unavailable.")

    if payload.privacy_mode == "cloud_allowed":
        if settings.ai_privacy_mode != "cloud_allowed":
            raise PolicyViolationError("System is strictly configured in local_only mode. Cloud inference is disabled.")
    model_to_use = resolve_feature_model(
        "assistant_model",
        requested_model=payload.model_identifier,
        privacy_mode=payload.privacy_mode,
    )
    capability = get_model_capability(model_to_use)
    if capability is None or capability.supports_embeddings:
        raise PolicyViolationError("Choose a writing model in Settings.")
    if not capability.is_local and (
        settings.ai_privacy_mode != "cloud_allowed" or payload.privacy_mode != "cloud_allowed"
    ):
        raise PolicyViolationError("This online model needs online AI enabled for this request.")

    result = await AssistantEngine.process_query(
        session=db,
        user_id=accounts[0].user_id,
        message=payload.message,
        account_ids=account_ids,
        email_ids=payload.context.email_ids,
        thread_ids=None,
        history=[{"role": h.role, "content": h.content} for h in payload.history],
        model=model_to_use,
    )

    return AssistantQueryResponse(
        answer=result["answer"],
        sources=[SourceReference(**s) for s in result["sources"]],
        model_identifier=result["model_identifier"],
        uncertainty_flag=result["uncertainty_flag"],
        actions=[AssistantActionProposal(**a) for a in result.get("actions", [])],
    )


class ExecutiveBriefingResponse(BaseModel):
    generated_at: str
    daily_tldr: str
    key_priorities: list[dict[str, Any]]
    action_items: list[dict[str, Any]]
    financial_updates: list[dict[str, Any]]
    unread_count: int


@router.get("/briefing", response_model=ExecutiveBriefingResponse)
async def get_executive_briefing(
    account_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
) -> ExecutiveBriefingResponse:
    """Returns a proactive AI executive daily digest of unread mail, priorities, and tasks."""
    from backend.app.services.ai.briefing_service import BriefingService

    account_ids = [account_id] if account_id else None
    briefing = await BriefingService.generate_briefing(session=db, account_ids=account_ids)
    return ExecutiveBriefingResponse(**briefing)
