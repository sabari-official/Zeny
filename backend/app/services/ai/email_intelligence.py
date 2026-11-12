"""AI Email Intelligence Service.

Provides real semantic categorization, smart multi-point summarization,
and reply suggestions using local Ollama inference or Google Gemini.
"""

import json
import logging
import re
from typing import Any

from backend.app.core.config import settings
from backend.app.services.ai.gemini_adapter import GeminiCloudAdapter
from backend.app.services.ai.ollama_adapter import OllamaService

logger = logging.getLogger("zeny.ai.intelligence")

CATEGORIZATION_PROMPT = """You are an intelligent email executive assistant.
Analyze the email and produce a JSON response conforming strictly to the requested schema.

Schema:
{
  "category": "career_and_professional" | "education_and_academics" | "development_and_projects" | "finance_and_billing" | "commerce_and_orders" | "personal_and_social" | "security_and_system",
  "subcategory": string,
  "priority": "low" | "normal" | "high" | "critical",
  "intent": string (one sentence describing the sender's goal),
  "summary": string (2-3 concise bullet points summarizing the message),
  "is_urgent": boolean,
  "needs_reply_soon": boolean,
  "is_action_required": boolean,
  "suggested_replies": [string, string, string] (3 natural quick reply options)
}

Respond ONLY with valid JSON. Do not wrap in markdown quotes if possible.
"""


class EmailIntelligenceService:
    """Orchestrates categorization, summarization, and draft suggestions."""

    @classmethod
    async def analyze_email(
        cls,
        subject: str | None,
        from_name: str | None,
        from_address: str,
        snippet: str | None,
        body_text: str | None,
        prefer_cloud: bool = False,
    ) -> dict[str, Any]:
        """Analyzes an email to extract categorization, summary, priority, and suggested replies."""
        email_content = (
            f"From: {from_name or ''} <{from_address}>\n"
            f"Subject: {subject or '(No Subject)'}\n\n"
            f"Content:\n{(body_text or snippet or '')[:4000]}"
        )

        messages = [
            {"role": "system", "content": CATEGORIZATION_PROMPT},
            {"role": "user", "content": email_content},
        ]

        raw_response = ""
        # 1. Determine model
        if prefer_cloud and settings.ai_privacy_mode == "cloud_allowed":
            try:
                raw_response = await GeminiCloudAdapter.generate_chat(
                    messages=messages,
                    model="gemini-2.5-flash",
                )
            except Exception as e:
                logger.warning("gemini_intelligence_fallback_to_local", error=str(e))

        if not raw_response:
            try:
                raw_response = await OllamaService.generate_chat(
                    messages=messages,
                    model=settings.ollama_chat_model,
                    base_url=settings.ollama_base_url,
                )
            except Exception as e:
                logger.warning("ollama_intelligence_unavailable", error=str(e))
                return cls._heuristic_fallback(subject, from_address, snippet, body_text)

        # 2. Parse response JSON
        try:
            # Strip code fences if present
            cleaned = raw_response.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
                cleaned = re.sub(r"\s*```$", "", cleaned)
            parsed = json.loads(cleaned.strip())
            return {
                "category": parsed.get("category", "personal_and_social"),
                "subcategory": parsed.get("subcategory", "direct_correspondence"),
                "priority": parsed.get("priority", "normal"),
                "intent": parsed.get("intent", snippet or subject or "General message"),
                "summary": parsed.get("summary", snippet or ""),
                "is_urgent": bool(parsed.get("is_urgent", False)),
                "needs_reply_soon": bool(parsed.get("needs_reply_soon", False)),
                "is_action_required": bool(parsed.get("is_action_required", False)),
                "suggested_replies": parsed.get(
                    "suggested_replies",
                    ["Thank you for the update.", "I will review and get back to you.", "Acknowledged."],
                ),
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
        needs_reply = any(k in text for k in ["please reply", "let me know", "waiting for your response", "confirm if", "rsvp"])
        is_action = is_urgent or needs_reply or any(k in text for k in ["sign", "review", "approve", "complete registration"])

        category = "personal_and_social"
        subcategory = "direct_correspondence"
        priority = "critical" if is_urgent else ("high" if is_action else "normal")

        if any(k in text for k in ["invoice", "receipt", "payment", "bank", "bill", "subscription", "statement", "debit", "credit card"]):
            category = "finance_and_billing"
            subcategory = "invoices_and_receipts"
        elif any(k in text for k in ["order", "shipped", "tracking", "delivery", "purchase", "package", "amazon", "cart"]):
            category = "commerce_and_orders"
            subcategory = "shipping_and_delivery"
        elif any(k in text for k in ["github", "gitlab", "pull request", "commit", "deployment", "pipeline", "docker", "aws", "bug"]):
            category = "development_and_projects"
            subcategory = "github_and_reviews"
        elif any(k in text for k in ["job", "interview", "hiring", "offer", "candidate", "resume", "application", "career"]):
            category = "career_and_professional"
            subcategory = "jobs_and_placements"
        elif any(k in text for k in ["security alert", "password", "2fa", "verification code", "suspicious login", "sign-in attempt"]):
            category = "security_and_system"
            subcategory = "login_alerts_and_2fa"
            priority = "high"
        elif any(k in text for k in ["course", "exam", "assignment", "grade", "university", "syllabus", "lecture", "student"]):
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
            "intent": sub_lower or "Email communication",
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

