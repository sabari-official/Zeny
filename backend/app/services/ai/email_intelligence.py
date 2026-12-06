"""AI Email Intelligence Service.

Provides real semantic categorization, smart multi-point summarization,
and reply suggestions using local Ollama inference or Google Gemini.
"""

import json
import re
from typing import Any

from backend.app.core.config import settings
from backend.app.observability.logging import get_logger
from backend.app.services.ai.gemini_adapter import GeminiCloudAdapter
from backend.app.services.ai.model_assignments import get_assigned_model
from backend.app.services.ai.ollama_adapter import OllamaService

logger = get_logger("zeny.ai.intelligence")

CATEGORIZATION_PROMPT = """You are an intelligent executive email assistant.
Analyze the email and produce a JSON response conforming strictly to the requested schema.
Choose the best existing broad category when one fits. If none fits, create a new concise,
reusable snake_case broad category based on the email topic. Under it, choose an existing
specific category when one fits, or create a concise, reusable specific category.
Do not create categories unique to one sender or one individual message. For example, use
travel as the broad category and flight_bookings as a specific category when those topics
are not represented yet. Reuse existing category names by meaning, not just exact words.
Existing broad categories:
{existing_categories}
Existing broad and specific category pairs:
{existing_subcategories}

Schema:
{
  "category": string (snake_case slug such as "career_and_professional",
    "finance_and_billing", or "development_and_projects"),
  "subcategory": string (specific topic, e.g. "internships", "invoices", "code_review", "security_alert"),
  "priority": "low" | "normal" | "high" | "critical",
  "intent": string (one crisp sentence describing the sender's goal or call-to-action),
  "summary": string (2-3 concise bullet points summarizing the core signal),
  "is_urgent": boolean,
  "needs_reply_soon": boolean,
  "is_action_required": boolean,
  "suggested_replies": [string, string, string] (3 natural quick reply options)
}

Respond ONLY with valid JSON. Do not wrap in markdown quotes if possible.
"""


def normalize_category_slug(value: str, fallback: str = "general") -> str:
    """Normalize model-created category names into stable reusable slugs."""
    slug = re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_")
    return slug[:50].strip("_") or fallback


def normalize_subcategory_slug(value: str) -> str:
    """Normalize model-created specific categories into stable reusable slugs."""
    return normalize_category_slug(value, fallback="general")


def canonicalize_category(slug: str) -> str:
    """Reuse the seven established broad categories and preserve new valid categories."""
    s = slug.lower().strip()
    if any(k in s for k in ("career", "job", "hiring", "placement", "interview", "resume", "internship")):
        return "career_and_professional"
    if any(k in s for k in ("education", "academic", "course", "campus", "exam", "university", "learning")):
        return "education_and_academics"
    if any(
        k in s
        for k in (
            "development",
            "devops",
            "cloud",
            "tech",
            "tool",
            "project",
            "code",
            "github",
            "bug",
            "software",
            "pipeline",
        )
    ):
        return "development_and_projects"
    if any(k in s for k in ("finance", "billing", "bank", "bill", "money", "pay", "tax", "invoice", "receipt")):
        return "finance_and_billing"
    if any(k in s for k in ("commerce", "order", "shop", "deliver", "shipping", "cart", "store", "purchase")):
        return "commerce_and_orders"
    if any(k in s for k in ("security", "alert", "auth", "2fa", "login", "password", "system")):
        return "security_and_system"
    return normalize_category_slug(s, fallback="personal_and_social")


class EmailIntelligenceService:
    """Orchestrates categorization, summarization, and draft suggestions."""

    _cloud_rate_limited_until: float = 0.0

    @classmethod
    def report_cloud_rate_limited(cls, duration_seconds: float = 300.0) -> None:
        """Activates a temporary cooldown when cloud inference quota is exhausted."""
        import time

        cls._cloud_rate_limited_until = time.time() + duration_seconds

    @classmethod
    def is_cloud_rate_limited(cls) -> bool:
        """Returns True if the cloud provider is currently in rate-limit cooldown."""
        import time

        return time.time() < cls._cloud_rate_limited_until

    @classmethod
    async def analyze_email(
        cls,
        subject: str | None,
        from_name: str | None,
        from_address: str,
        snippet: str | None,
        body_text: str | None,
        prefer_cloud: bool = False,
        priority: bool = True,
        existing_categories: list[str] | None = None,
        existing_subcategories: list[tuple[str, str]] | None = None,
    ) -> dict[str, Any]:
        """Analyzes an email to extract categorization, summary, priority, and suggested replies."""
        email_content = (
            f"From: {from_name or ''} <{from_address}>\n"
            f"Subject: {subject or '(No Subject)'}\n\n"
            f"Content:\n{(body_text or snippet or '')[:1200]}"
        )

        available_categories = sorted(set(existing_categories or []))
        category_context = "\n".join(f"- {category}" for category in available_categories) or "(None yet)"
        available_subcategories = existing_subcategories or []
        subcategory_context = (
            "\n".join(f"- {category}: {subcategory}" for category, subcategory in available_subcategories)
            or "(No specific categories exist yet.)"
        )
        messages = [
            {
                "role": "system",
                "content": CATEGORIZATION_PROMPT.replace("{existing_categories}", category_context).replace(
                    "{existing_subcategories}", subcategory_context
                ),
            },
            {"role": "user", "content": email_content},
        ]

        raw_response = ""
        assigned_model = get_assigned_model("email_summary_model")
        # 1. Determine model
        from backend.app.services.ai.capability_registry import get_model_capability

        assigned_capability = get_model_capability(assigned_model)
        if (
            prefer_cloud
            and assigned_capability is not None
            and not assigned_capability.is_local
            and settings.ai_privacy_mode == "cloud_allowed"
            and not cls.is_cloud_rate_limited()
        ):
            try:
                raw_response = await GeminiCloudAdapter.generate_chat(
                    messages=messages,
                    model=assigned_model,
                )
            except Exception as e:
                err_str = str(e)
                if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str or "quota" in err_str.lower():
                    cls.report_cloud_rate_limited(300.0)
                    logger.warning(
                        "gemini_rate_limit_cooldown_activated",
                        cooldown_seconds=300,
                        error=err_str[:200],
                    )
                else:
                    logger.warning("gemini_intelligence_fallback_to_local", error=err_str)

        if not raw_response:
            if await OllamaService.check_reachability(settings.ollama_base_url):
                try:
                    local_model = (
                        assigned_model
                        if assigned_capability and assigned_capability.is_local
                        else settings.ollama_chat_model
                    )
                    raw_response = await OllamaService.generate_chat(
                        messages=messages,
                        model=local_model,
                        base_url=settings.ollama_base_url,
                        priority=priority,
                    )
                except Exception as e:
                    logger.warning("ollama_intelligence_failed", error=str(e))
                    return cls._heuristic_fallback(subject, from_address, snippet, body_text)
            else:
                return cls._heuristic_fallback(subject, from_address, snippet, body_text)

        # 2. Parse response JSON with resilient extraction
        try:
            cleaned = raw_response.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
                cleaned = re.sub(r"\s*```$", "", cleaned)

            # Extract outermost JSON block if conversational preamble is present
            json_match = re.search(r"\{.*\}", cleaned, re.DOTALL)
            json_text = json_match.group(0) if json_match else cleaned
            parsed = json.loads(json_text)

            # Sanitize summary into a clean string (LLMs like Gemini often return a list of bullet points)
            raw_summary = parsed.get("summary")
            if isinstance(raw_summary, list):
                summary = "\n• " + "\n• ".join(str(s).strip() for s in raw_summary if s)
            elif isinstance(raw_summary, str):
                summary = raw_summary.strip()
            elif raw_summary is not None:
                summary = str(raw_summary).strip()
            else:
                summary = snippet or ""

            # Sanitize intent into a clean string under 255 chars
            raw_intent = parsed.get("intent")
            if isinstance(raw_intent, list):
                intent = " ".join(str(s).strip() for s in raw_intent if s)
            elif isinstance(raw_intent, str):
                intent = raw_intent.strip()
            elif raw_intent is not None:
                intent = str(raw_intent).strip()
            else:
                intent = snippet or subject or "General message"
            if len(intent) > 255:
                intent = intent[:252] + "..."

            # Reuse established broad categories while retaining new normalized category slugs.
            category = canonicalize_category(str(parsed.get("category") or "personal_and_social"))[:50]
            subcategory = normalize_subcategory_slug(str(parsed.get("subcategory") or "general"))

            # Sanitize priority
            priority = str(parsed.get("priority", "normal")).strip().lower()
            if priority not in ("low", "normal", "high", "critical"):
                priority = "normal"

            # Sanitize suggested_replies (must be list of strings)
            raw_replies = parsed.get("suggested_replies")
            if isinstance(raw_replies, list):
                suggested_replies = [str(r).strip() for r in raw_replies if r][:3]
            else:
                suggested_replies = [
                    "Thank you for the update.",
                    "I will review and get back to you.",
                    "Acknowledged.",
                ]

            return {
                "category": category,
                "subcategory": subcategory,
                "priority": priority,
                "intent": intent,
                "summary": summary,
                "is_urgent": bool(parsed.get("is_urgent", False)),
                "needs_reply_soon": bool(parsed.get("needs_reply_soon", False)),
                "is_action_required": bool(parsed.get("is_action_required", False)),
                "suggested_replies": suggested_replies,
            }
        except Exception:
            return cls._heuristic_fallback(subject, from_address, snippet, body_text)

    @classmethod
    def _heuristic_fallback(
        cls,
        subject: str | None,
        from_address: str,
        snippet: str | None,
        body_text: str | None,
    ) -> dict[str, Any]:
        """High-accuracy fallback rule engine when local Ollama is offline."""
        text = f"{subject or ''} {from_address} {snippet or ''} {body_text or ''}".lower()
        sub_lower = (subject or "").lower()

        # Urgency & Action detection
        is_urgent = any(k in text for k in ["urgent", "action required", "immediately", "deadline", "expires tonight"])
        needs_reply = any(
            k in text
            for k in [
                "please reply",
                "let me know",
                "waiting for your response",
                "confirm if",
                "rsvp",
            ]
        )
        is_action = (
            is_urgent or needs_reply or any(k in text for k in ["sign", "review", "approve", "complete registration"])
        )

        category = "personal_and_social"
        subcategory = "direct_correspondence"
        priority = "critical" if is_urgent else ("high" if is_action else "normal")

        if any(
            k in text
            for k in [
                "invoice",
                "receipt",
                "payment",
                "bank",
                "bill",
                "subscription",
                "statement",
                "debit",
                "credit card",
            ]
        ):
            category = "finance_and_billing"
            subcategory = "invoices_and_receipts"
        elif any(
            k in text
            for k in [
                "order",
                "shipped",
                "tracking",
                "delivery",
                "purchase",
                "package",
                "amazon",
                "cart",
            ]
        ):
            category = "commerce_and_orders"
            subcategory = "shipping_and_delivery"
        elif any(
            k in text
            for k in [
                "github",
                "gitlab",
                "pull request",
                "commit",
                "deployment",
                "pipeline",
                "docker",
                "aws",
                "bug",
            ]
        ):
            category = "development_and_projects"
            subcategory = "github_and_reviews"
        elif any(
            k in text
            for k in [
                "job",
                "interview",
                "hiring",
                "offer",
                "candidate",
                "resume",
                "application",
                "career",
            ]
        ):
            category = "career_and_professional"
            subcategory = "jobs_and_placements"
        elif any(
            k in text
            for k in [
                "security alert",
                "password",
                "2fa",
                "verification code",
                "suspicious login",
                "sign-in attempt",
            ]
        ):
            category = "security_and_system"
            subcategory = "login_alerts_and_2fa"
            priority = "high"
        elif any(
            k in text
            for k in [
                "course",
                "exam",
                "assignment",
                "grade",
                "university",
                "syllabus",
                "lecture",
                "student",
            ]
        ):
            category = "education_and_academics"
            subcategory = "courses_and_certifications"

        summary = snippet or sub_lower
        if body_text and len(body_text.strip()) > 20:
            first_lines = [line.strip() for line in body_text.splitlines() if line.strip()][:3]
            summary = "\n• " + "\n• ".join(first_lines)

        return {
            "category": category,
            "subcategory": subcategory,
            "priority": priority,
            "intent": (sub_lower or "Email communication")[:250],
            "summary": summary,
            "is_urgent": is_urgent,
            "needs_reply_soon": needs_reply,
            "is_action_required": is_action,
            "suggested_replies": [
                "Thank you for the update.",
                "I have received this and will review.",
                "Could you provide further clarification?",
            ],
        }
