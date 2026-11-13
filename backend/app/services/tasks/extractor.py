import logging
import re
import uuid
from datetime import UTC, datetime

from dateutil import parser as date_parser
from pydantic import BaseModel, Field

from backend.app.models.email import Email
from backend.app.models.tasks import ActionItem

logger = logging.getLogger("gmail_agent.task_extractor")


class ExtractedActionProposal(BaseModel):
    title: str = Field(..., max_length=500)
    description: str | None = None
    due_at: datetime | None = None
    due_date_evidence: str | None = None
    confidence: float = Field(default=0.5, ge=0.0, le=1.0)
    source_email_id: uuid.UUID | None = None


# Deterministic deadline pattern matchers with evidence capture
DEADLINE_PATTERNS = [
    # "by Friday", "by tomorrow", "due by Oct 25", "deadline: Nov 1"
    re.compile(
        r"(?:due(?:\s+date)?(?:\s+is|\s*[:=-])?\s*|deadline(?:\s*[:=-])?\s*|by\s+)"
        r"([A-Za-z0-9, /.-]+?)(?:\.|\n|$|,|\))",
        re.IGNORECASE,
    ),
    # "please submit before Dec 1"
    re.compile(
        r"(?:please\s+(?:submit|complete|send|review)\s+(?:by|before)\s+)"
        r"([A-Za-z0-9, /.-]+?)(?:\.|\n|$|,|\))",
        re.IGNORECASE,
    ),
]

ACTION_PHRASE_PATTERNS = [
    re.compile(
        r"(?:(?:please|can you|could you|action needed|to do)\s*[:=-]?\s*)([^\n.!?]{10,200})",
        re.IGNORECASE,
    ),
    re.compile(
        r"(?:I will|we need to|reminder to)\s+([^\n.!?]{10,200})",
        re.IGNORECASE,
    ),
]


class TaskExtractionService:
    """Deterministic, evidence-grounded task extraction service.

    Adheres strictly to FR-TASK-001, FR-TASK-002, and FR-AI-005:
    - Never fabricates deadlines or commitments.
    - Requires explicit textual evidence quotes for derived due dates.
    - Generated items default to status='suggested'.
    """

    @staticmethod
    def extract_from_email(email: Email) -> list[ExtractedActionProposal]:
        """Extract task and action candidates from an email subject and body."""
        body = email.body_text or ""
        subject = email.subject or ""
        text = f"{subject}\n\n{body}"

        proposals: list[ExtractedActionProposal] = []

        # Find action statements in body first
        found_actions: list[tuple[str, str]] = []
        for pat in ACTION_PHRASE_PATTERNS:
            for match in pat.finditer(body):
                action_text = match.group(1).strip()
                if len(action_text) > 8:
                    found_actions.append((action_text, match.group(0).strip()))

        # If no explicit action in body, check subject or phrases
        if not found_actions:
            for pat in ACTION_PHRASE_PATTERNS:
                for match in pat.finditer(subject):
                    action_text = match.group(1).strip()
                    if len(action_text) > 8:
                        found_actions.append((action_text, match.group(0).strip()))

        # If still no action pattern matched, check if subject implies action
        if not found_actions and any(
            kw in subject.lower()
            for kw in [
                "action required",
                "action needed",
                "todo",
                "follow up",
                "deadline",
                "urgent",
            ]
        ):
            found_actions.append((subject.strip(), subject.strip()))

        # For each found action candidate, look for deadlines and evidence
        for action_text, _evidence_snippet in found_actions[:5]:
            due_dt: datetime | None = None
            date_evidence: str | None = None
            confidence = 0.70

            for d_pat in DEADLINE_PATTERNS:
                m = d_pat.search(text)
                if m:
                    raw_date_str = m.group(1).strip()[:60]
                    evidence_str = m.group(0).strip()
                    try:
                        # Attempt safe bounded date parsing
                        parsed = date_parser.parse(raw_date_str, fuzzy=True)
                        if parsed.tzinfo is None:
                            parsed = parsed.replace(tzinfo=UTC)
                        due_dt = parsed
                        date_evidence = f"Extracted from: '{evidence_str}'"
                        confidence = 0.85
                        break
                    except (ValueError, OverflowError):
                        continue

            proposal = ExtractedActionProposal(
                title=action_text[:490],
                description=f"Action identified from email: {subject}",
                due_at=due_dt,
                due_date_evidence=date_evidence,
                confidence=confidence,
                source_email_id=email.id,
            )
            proposals.append(proposal)

        return proposals

    @staticmethod
    def to_action_item_model(
        proposal: ExtractedActionProposal,
        user_id: uuid.UUID,
        gmail_account_id: uuid.UUID,
    ) -> ActionItem:
        """Convert validated proposal to SQLAlchemy ActionItem model."""
        return ActionItem(
            user_id=user_id,
            gmail_account_id=gmail_account_id,
            source_email_id=proposal.source_email_id,
            title=proposal.title,
            description=proposal.description,
            due_at=proposal.due_at,
            due_date_evidence=proposal.due_date_evidence,
            status="suggested",  # Mandatory per FR-TASK-001
            confidence=proposal.confidence,
        )
