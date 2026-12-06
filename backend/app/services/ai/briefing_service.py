"""Executive Daily Briefing Service.

Synthesizes unread messages, urgent communications, and upcoming deadlines
into an actionable executive summary for the user upon startup or on-demand.
"""

import asyncio
import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.account import GmailAccount
from backend.app.models.email import Email
from backend.app.models.tasks import ActionItem
from backend.app.observability.logging import get_logger
from backend.app.services.ai.capability_registry import get_model_capability
from backend.app.services.ai.email_intelligence import EmailIntelligenceService
from backend.app.services.ai.model_assignments import get_assigned_model
from backend.app.services.ai.model_router import ModelRouter
from backend.app.services.ai.ollama_adapter import OllamaService

logger = get_logger("zeny.ai.briefing")

BRIEFING_SYSTEM_PROMPT = """You are an elite executive chief of staff.
Your job is to read recent emails and pending tasks, then produce a concise
Executive Morning Briefing in strict JSON format.

JSON Schema:
{
  "daily_tldr": "A 2-sentence executive summary of the overall inbox status and key priority.",
  "key_priorities": [
    {
      "email_id": "string",
      "sender": "string",
      "subject": "string",
      "action_summary": "1 sentence describing what action is needed"
    }
  ],
  "financial_updates": [
    {
      "email_id": "string",
      "subject": "string",
      "amount_or_details": "string"
    }
  ]
}

Return only valid JSON. Keep summaries crisp and actionable. Limit the output to
3 key priorities and 3 financial updates.
"""


class BriefingService:
    """Generates proactive executive inbox briefings."""

    @classmethod
    async def generate_briefing(
        cls,
        session: AsyncSession,
        account_ids: list[uuid.UUID] | None = None,
    ) -> dict[str, Any]:
        """Generates a structured executive digest for the given accounts or all active accounts."""
        if not account_ids:
            acc_stmt = select(GmailAccount.id).where(
                GmailAccount.profile_id == settings.local_profile_id,
                GmailAccount.status == "active",
            )
            acc_res = await session.execute(acc_stmt)
            account_ids = list(acc_res.scalars().all())

        if not account_ids:
            return {
                "generated_at": datetime.now(UTC).isoformat(),
                "daily_tldr": "No active accounts connected. Connect one to receive briefings.",
                "key_priorities": [],
                "action_items": [],
                "financial_updates": [],
                "unread_count": 0,
            }

        # 1. Fetch unread or recent emails from past 72 hours
        cutoff = datetime.now(UTC) - timedelta(days=3)
        email_stmt = (
            select(Email)
            .where(
                Email.gmail_account_id.in_(account_ids),
                Email.internal_date >= cutoff,
            )
            .order_by(Email.internal_date.desc())
            .limit(40)
        )
        emails = (await session.execute(email_stmt)).scalars().all()
        unread_count = sum(1 for e in emails if e.is_unread)

        # 2. Fetch pending tasks
        task_stmt = (
            select(ActionItem)
            .where(
                ActionItem.gmail_account_id.in_(account_ids),
                ActionItem.status.in_(["suggested", "accepted"]),
            )
            .order_by(ActionItem.created_at.desc())
            .limit(10)
        )
        tasks = (await session.execute(task_stmt)).scalars().all()
        task_list = [
            {
                "id": str(t.id),
                "title": t.title,
                "due_at": t.due_at.isoformat() if t.due_at else None,
                "status": t.status,
            }
            for t in tasks
        ]

        if not emails and not tasks:
            return {
                "generated_at": datetime.now(UTC).isoformat(),
                "daily_tldr": "No unread messages or pending action items in the last 72 hours.",
                "key_priorities": [],
                "action_items": [],
                "financial_updates": [],
                "unread_count": 0,
            }

        # Prepare bounded digest payload so small local models reply fast.
        email_summaries = []
        for e in emails[:8]:
            email_summaries.append(
                f"- [ID: {e.id}] From: {e.from_name or e.from_address} | "
                f"Subject: {e.subject or '(No Subject)'} | Urgent: {e.is_urgent} | "
                f"Needs Reply: {e.needs_reply_soon} | Snippet: {e.snippet or ''}"
            )

        prompt_content = (
            "Here are the recent messages in the user's inbox:\n"
            + "\n".join(email_summaries)
            + f"\n\nTotal Unread Messages: {unread_count}\nPending Action Tasks: {len(tasks)}"
        )

        messages = [
            {"role": "system", "content": BRIEFING_SYSTEM_PROMPT},
            {"role": "user", "content": prompt_content},
        ]

        cloud_available = (
            settings.ai_privacy_mode == "cloud_allowed"
            and bool(settings.gemini_api_key)
            and not EmailIntelligenceService.is_cloud_rate_limited()
        )
        ollama_available = await OllamaService.check_reachability(settings.ollama_base_url)

        if not cloud_available and not ollama_available:
            return cls._heuristic_briefing(emails, tasks, unread_count)

        assigned_model = get_assigned_model("assistant_model")
        assigned_capability = get_model_capability(assigned_model)
        model_to_use = assigned_model
        if assigned_capability is None or (not assigned_capability.is_local and not cloud_available):
            model_to_use = settings.ollama_chat_model

        using_local_model = assigned_capability is None or assigned_capability.is_local or not cloud_available
        if using_local_model and OllamaService.is_busy():
            logger.info("briefing_local_model_busy_using_heuristic")
            return cls._heuristic_briefing(emails, tasks, unread_count)

        try:
            raw_json = await asyncio.wait_for(
                ModelRouter.route_chat_query(
                    user_id=settings.local_profile_id,
                    messages=messages,
                    requested_model=model_to_use,
                    task_type="executive_briefing",
                    session=session,
                ),
                timeout=18.0,
            )

            # Strip code fences and find JSON
            cleaned = raw_json.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
                cleaned = re.sub(r"\s*```$", "", cleaned)
            match = re.search(r"\{.*\}", cleaned, re.DOTALL)
            parsed = json.loads(match.group(0)) if match else json.loads(cleaned)

            return {
                "generated_at": datetime.now(UTC).isoformat(),
                "daily_tldr": parsed.get("daily_tldr", f"You have {unread_count} unread messages requiring attention."),
                "key_priorities": parsed.get("key_priorities", []),
                "action_items": task_list,
                "financial_updates": parsed.get("financial_updates", []),
                "unread_count": unread_count,
            }
        except Exception as err:
            err_str = str(err)
            if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str:
                EmailIntelligenceService.report_cloud_rate_limited(300.0)
            logger.info("briefing_llm_synthesis_fallback_to_heuristic", reason=err_str[:120])
            return cls._heuristic_briefing(emails, tasks, unread_count)

    @classmethod
    def _heuristic_briefing(
        cls,
        emails: list[Email],
        tasks: list[ActionItem],
        unread_count: int,
    ) -> dict[str, Any]:
        """Deterministic fallback briefing when LLM service is offline."""
        priorities = []
        financial = []

        for e in emails:
            if (e.is_urgent or e.needs_reply_soon or e.is_action_required) and len(priorities) < 3:
                priorities.append(
                    {
                        "email_id": str(e.id),
                        "sender": e.from_name or e.from_address,
                        "subject": e.subject or "(No Subject)",
                        "action_summary": e.ai_intent or e.snippet or "Action needed on this conversation.",
                    }
                )
            if (
                e.ai_category == "finance_and_billing"
                or any(k in (e.subject or "").lower() for k in ["invoice", "receipt", "payment", "bill"])
            ) and len(financial) < 3:
                # Extract currency amount if present
                full_fin_text = f"{e.subject or ''} {e.snippet or ''}"
                amt_match = re.search(
                    r"([$€£₹]\s*[\d,]+(?:\.\d{2})?|[\d,]+(?:\.\d{2})?\s*(?:USD|EUR|INR|GBP))",
                    full_fin_text,
                    re.IGNORECASE,
                )
                amount_str = f"Amount: {amt_match.group(0)}" if amt_match else "Payment / Invoice notice"
                financial.append(
                    {
                        "email_id": str(e.id),
                        "subject": e.subject or "Billing update",
                        "amount_or_details": f"{amount_str} — {e.snippet or 'Statement received'}",
                    }
                )

        return {
            "generated_at": datetime.now(UTC).isoformat(),
            "daily_tldr": (f"You have {unread_count} unread messages and {len(tasks)} pending tasks awaiting review."),
            "key_priorities": priorities,
            "action_items": [
                {
                    "id": str(t.id),
                    "title": t.title,
                    "due_at": t.due_at.isoformat() if t.due_at else None,
                    "status": t.status,
                }
                for t in tasks
            ],
            "financial_updates": financial,
            "unread_count": unread_count,
        }
