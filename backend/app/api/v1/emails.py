import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import AppError, NotFoundError
from backend.app.core.ownership import get_profile_account
from backend.app.db.repositories.email_repository import EmailRepository
from backend.app.db.session import get_db
from backend.app.models.account import GmailAccount
from backend.app.models.email import Email
from backend.app.services.ai.email_intelligence import (
    EmailIntelligenceService,
    canonicalize_category,
    normalize_subcategory_slug,
)
from backend.app.services.gmail.outbound import modify_remote_gmail_labels

router = APIRouter(tags=["Emails"])


class EmailListItem(BaseModel):
    id: str
    gmail_account_id: str
    thread_id: str
    from_name: str | None
    from_address: str
    subject: str | None
    snippet: str | None
    internal_date: str
    is_unread: bool
    is_starred: bool
    provider_labels: list[str]
    ai_category: str | None = None
    ai_subcategory: str | None = None
    ai_priority: str | None = None
    ai_intent: str | None = None
    ai_summary: str | None = None
    is_urgent: bool = False
    needs_reply_soon: bool = False
    is_action_required: bool = False


class EmailDetailResponse(EmailListItem):
    body_text: str | None
    body_html_sanitized: str | None
    recipients: list[dict[str, Any]]
    attachments: list[dict[str, Any]]
    suggested_replies: list[str] = []


class ThreadMessageItem(EmailListItem):
    body_text: str | None = None
    body_html_sanitized: str | None = None
    recipients: list[dict[str, Any]] = []
    attachments: list[dict[str, Any]] = []


class ThreadResponse(BaseModel):
    id: str
    gmail_thread_id: str
    subject_normalized: str | None
    messages: list[ThreadMessageItem]


class EmailCountsResponse(BaseModel):
    total: int
    unread: int
    starred: int
    urgent: int
    action_required: int
    reply_soon: int


class SubcategorySummaryItem(BaseModel):
    subcategory: str
    label: str
    total_count: int
    unread_count: int
    urgent_count: int


class CategorySummaryItem(BaseModel):
    category: str
    label: str
    emoji: str
    total_count: int
    unread_count: int
    urgent_count: int
    subcategories: list[SubcategorySummaryItem]


def _format_utc_iso(dt: datetime | None) -> str:
    if not dt:
        return datetime.now(UTC).isoformat()
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.isoformat()


def _serialize_email_item(e: Email) -> EmailListItem:
    return EmailListItem(
        id=str(e.id),
        gmail_account_id=str(e.gmail_account_id),
        thread_id=str(e.thread_id),
        from_name=e.from_name,
        from_address=e.from_address,
        subject=e.subject,
        snippet=e.snippet,
        internal_date=_format_utc_iso(e.internal_date),
        is_unread=e.is_unread,
        is_starred=e.is_starred,
        provider_labels=e.provider_labels or [],
        ai_category=canonicalize_category(str(e.ai_category)) if e.ai_category else None,
        ai_subcategory=normalize_subcategory_slug(str(e.ai_subcategory)) if e.ai_subcategory else None,
        ai_priority=e.ai_priority,
        ai_intent=e.ai_intent,
        ai_summary=e.ai_summary,
        is_urgent=e.is_urgent,
        needs_reply_soon=e.needs_reply_soon,
        is_action_required=e.is_action_required,
    )


async def _get_owned_email(
    db: AsyncSession,
    account_id: uuid.UUID,
    email_id: uuid.UUID,
) -> Email:
    """Load an email only after verifying its account belongs to this profile."""
    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Email not found.")
    email = await db.scalar(select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id))
    if email is None:
        raise NotFoundError("Email not found.")
    return email


async def _apply_remote_gmail_labels(
    *,
    account_id: uuid.UUID,
    gmail_message_id: str,
    add_labels: list[str] | None,
    remove_labels: list[str] | None,
    db: AsyncSession,
) -> None:
    if not await modify_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=gmail_message_id,
        add_labels=add_labels,
        remove_labels=remove_labels,
        db=db,
    ):
        raise AppError(
            "GMAIL_MODIFY_FAILED",
            "Gmail did not confirm this change. The local mailbox was not updated.",
            status_code=502,
        )


async def _resolve_matching_taxonomy_values(
    db: AsyncSession,
    account_ids: list[uuid.UUID],
    category: str | None,
    subcategory: str | None,
) -> tuple[list[str] | None, list[str] | None]:
    """Map canonical category/subcategory filters back to matching stored column values."""
    ai_categories: list[str] | None = None
    ai_subcategories: list[str] | None = None

    if category and category.strip():
        target_category = canonicalize_category(category.strip())
        cat_rows = await db.execute(
            select(Email.ai_category)
            .where(Email.gmail_account_id.in_(account_ids), Email.ai_category.isnot(None))
            .distinct()
        )
        ai_categories = [
            str(raw)
            for (raw,) in cat_rows.all()
            if raw and canonicalize_category(str(raw)) == target_category
        ]

    if subcategory and subcategory.strip():
        target_subcategory = normalize_subcategory_slug(subcategory.strip())
        sub_rows = await db.execute(
            select(Email.ai_subcategory)
            .where(Email.gmail_account_id.in_(account_ids), Email.ai_subcategory.isnot(None))
            .distinct()
        )
        ai_subcategories = [
            str(raw)
            for (raw,) in sub_rows.all()
            if raw and normalize_subcategory_slug(str(raw)) == target_subcategory
        ]

    return ai_categories, ai_subcategories


async def _list_filtered_emails(
    *,
    db: AsyncSession,
    account_ids: list[uuid.UUID],
    limit: int,
    offset: int,
    unread_only: bool,
    read_only: bool,
    urgent_only: bool,
    reply_soon_only: bool,
    action_required_only: bool,
    q: str | None,
    category: str | None,
    subcategory: str | None,
) -> list[EmailListItem]:
    if not account_ids:
        return []
    ai_categories, ai_subcategories = await _resolve_matching_taxonomy_values(
        db, account_ids, category, subcategory
    )
    repo = EmailRepository(db)
    emails = await repo.list_emails_for_accounts(
        account_ids=account_ids,
        limit=limit,
        offset=offset,
        unread_only=unread_only,
        read_only=read_only,
        urgent_only=urgent_only,
        reply_soon_only=reply_soon_only,
        action_required_only=action_required_only,
        ai_categories=ai_categories,
        ai_subcategories=ai_subcategories,
        search_query=q.strip() if q and q.strip() else None,
    )
    return [_serialize_email_item(e) for e in emails]


@router.get("/emails/unified", response_model=list[EmailListItem])
async def list_unified_emails(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    unread_only: bool = Query(False),
    read_only: bool = Query(False),
    urgent_only: bool = Query(False),
    reply_soon_only: bool = Query(False),
    action_required_only: bool = Query(False),
    q: str | None = Query(None, max_length=200),
    category: str | None = Query(None, max_length=100),
    subcategory: str | None = Query(None, max_length=100),
    db: AsyncSession = Depends(get_db),
) -> list[EmailListItem]:
    """Retrieves paginated emails globally unified across all authorized Gmail accounts."""
    accts_res = await db.execute(
        select(GmailAccount.id).where(
            GmailAccount.profile_id == settings.local_profile_id,
            GmailAccount.status == "active",
        )
    )
    account_ids = list(accts_res.scalars().all())
    return await _list_filtered_emails(
        db=db,
        account_ids=account_ids,
        limit=limit,
        offset=offset,
        unread_only=unread_only,
        read_only=read_only,
        urgent_only=urgent_only,
        reply_soon_only=reply_soon_only,
        action_required_only=action_required_only,
        q=q,
        category=category,
        subcategory=subcategory,
    )


@router.get("/emails/counts", response_model=EmailCountsResponse)
async def get_email_counts(
    account_id: uuid.UUID | None = Query(None),
    db: AsyncSession = Depends(get_db),
) -> EmailCountsResponse:
    """Returns exact aggregate counts for the sidebar and header badges across the mailbox."""
    from sqlalchemy import func

    if account_id:
        acc = await db.scalar(
            select(GmailAccount.id).where(
                GmailAccount.id == account_id,
                GmailAccount.profile_id == settings.local_profile_id,
            )
        )
        if not acc:
            return EmailCountsResponse(total=0, unread=0, starred=0, urgent=0, action_required=0, reply_soon=0)
        account_ids = [account_id]
    else:
        accts_res = await db.execute(
            select(GmailAccount.id).where(
                GmailAccount.profile_id == settings.local_profile_id,
                GmailAccount.status == "active",
            )
        )
        account_ids = accts_res.scalars().all()
        if not account_ids:
            return EmailCountsResponse(total=0, unread=0, starred=0, urgent=0, action_required=0, reply_soon=0)

    total = (
        await db.execute(select(func.count(Email.id)).where(Email.gmail_account_id.in_(account_ids)))
    ).scalar() or 0
    unread = (
        await db.execute(
            select(func.count(Email.id)).where(Email.gmail_account_id.in_(account_ids), Email.is_unread.is_(True))
        )
    ).scalar() or 0
    starred = (
        await db.execute(
            select(func.count(Email.id)).where(Email.gmail_account_id.in_(account_ids), Email.is_starred.is_(True))
        )
    ).scalar() or 0
    urgent = (
        await db.execute(
            select(func.count(Email.id)).where(Email.gmail_account_id.in_(account_ids), Email.is_urgent.is_(True))
        )
    ).scalar() or 0
    action_req = (
        await db.execute(
            select(func.count(Email.id)).where(
                Email.gmail_account_id.in_(account_ids), Email.is_action_required.is_(True)
            )
        )
    ).scalar() or 0
    reply_soon = (
        await db.execute(
            select(func.count(Email.id)).where(
                Email.gmail_account_id.in_(account_ids), Email.needs_reply_soon.is_(True)
            )
        )
    ).scalar() or 0

    return EmailCountsResponse(
        total=total,
        unread=unread,
        starred=starred,
        urgent=urgent,
        action_required=action_req,
        reply_soon=reply_soon,
    )


@router.get("/emails/categories", response_model=list[CategorySummaryItem])
async def list_email_categories(
    account_id: uuid.UUID | None = Query(None),
    db: AsyncSession = Depends(get_db),
) -> list[CategorySummaryItem]:
    """Returns dynamic AI categories discovered across emails with unread and total counts."""
    if account_id:
        acc = await db.scalar(
            select(GmailAccount.id).where(
                GmailAccount.id == account_id,
                GmailAccount.profile_id == settings.local_profile_id,
            )
        )
        if not acc:
            return []
        account_ids = [account_id]
    else:
        accts_res = await db.execute(
            select(GmailAccount.id).where(
                GmailAccount.profile_id == settings.local_profile_id,
                GmailAccount.status == "active",
            )
        )
        account_ids = accts_res.scalars().all()
        if not account_ids:
            return []

    stmt = (
        select(
            Email.ai_category,
            func.count(Email.id).label("total_count"),
            func.sum(case((Email.is_unread.is_(True), 1), else_=0)).label("unread_count"),
            func.sum(case((Email.is_urgent.is_(True), 1), else_=0)).label("urgent_count"),
        )
        .where(Email.gmail_account_id.in_(account_ids), Email.ai_category.isnot(None))
        .group_by(Email.ai_category)
        .order_by(func.count(Email.id).desc())
    )
    res = await db.execute(stmt)
    rows = res.fetchall()

    CATEGORY_METADATA: dict[str, tuple[str, str]] = {
        "career_and_professional": ("Jobs & Placements", "🎓"),
        "finance_and_billing": ("Banking & Bills", "💳"),
        "development_and_projects": ("DevOps & Cloud", "💻"),
        "personal_and_social": ("Direct & Social", "💬"),
        "commerce_and_orders": ("Orders & Shopping", "📦"),
        "security_and_system": ("Security & Alerts", "🛡️"),
        "education_and_academics": ("Campus & Learning", "📚"),
    }

    stats_map: dict[str, dict[str, int]] = {}

    for cat_slug, total, unread, urgent in rows:
        if not cat_slug:
            continue
        c_slug = canonicalize_category(str(cat_slug))
        counts = stats_map.setdefault(c_slug, {"total": 0, "unread": 0, "urgent": 0})
        counts["total"] += int(total or 0)
        counts["unread"] += int(unread or 0)
        counts["urgent"] += int(urgent or 0)

    subcategory_stmt = (
        select(
            Email.ai_category,
            Email.ai_subcategory,
            func.count(Email.id).label("total_count"),
            func.sum(case((Email.is_unread.is_(True), 1), else_=0)).label("unread_count"),
            func.sum(case((Email.is_urgent.is_(True), 1), else_=0)).label("urgent_count"),
        )
        .where(
            Email.gmail_account_id.in_(account_ids),
            Email.ai_category.isnot(None),
            Email.ai_subcategory.isnot(None),
        )
        .group_by(Email.ai_category, Email.ai_subcategory)
        .order_by(func.count(Email.id).desc())
    )
    subcategory_result = await db.execute(subcategory_stmt)
    subcategories_by_category: dict[str, dict[str, dict[str, int]]] = {}
    for cat_slug, subcategory_slug, total, unread, urgent in subcategory_result.all():
        if not cat_slug or not subcategory_slug:
            continue
        category_slug = canonicalize_category(str(cat_slug))
        subcategory = normalize_subcategory_slug(str(subcategory_slug))
        counts = subcategories_by_category.setdefault(category_slug, {}).setdefault(
            subcategory,
            {"total": 0, "unread": 0, "urgent": 0},
        )
        counts["total"] += int(total or 0)
        counts["unread"] += int(unread or 0)
        counts["urgent"] += int(urgent or 0)

    result: list[CategorySummaryItem] = []
    category_slugs = sorted(
        set(stats_map) | set(subcategories_by_category),
        key=lambda slug: (-stats_map.get(slug, {}).get("total", 0), slug),
    )
    for slug in category_slugs:
        stats = stats_map.get(slug, {"total": 0, "unread": 0, "urgent": 0})
        label, emoji = CATEGORY_METADATA.get(
            slug,
            (" ".join(word.capitalize() for word in slug.split("_") if word), "📁"),
        )
        result.append(
            CategorySummaryItem(
                category=slug,
                label=label,
                emoji=emoji,
                total_count=stats["total"],
                unread_count=stats["unread"],
                urgent_count=stats["urgent"],
                subcategories=[
                    SubcategorySummaryItem(
                        subcategory=subcategory,
                        label=" ".join(word.capitalize() for word in subcategory.split("_") if word),
                        total_count=counts["total"],
                        unread_count=counts["unread"],
                        urgent_count=counts["urgent"],
                    )
                    for subcategory, counts in sorted(
                        subcategories_by_category.get(slug, {}).items(),
                        key=lambda item: (-item[1]["total"], item[0]),
                    )
                ],
            )
        )
    return result


@router.patch("/emails/{email_id}/toggle-star")
async def toggle_star_status(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Toggles email starred state locally and syncs label to Gmail API."""
    email = await _get_owned_email(db, account_id, email_id)

    new_state = not email.is_starred
    labels = list(email.provider_labels or [])
    if new_state and "STARRED" not in labels:
        labels.append("STARRED")
    elif not new_state and "STARRED" in labels:
        labels.remove("STARRED")

    await _apply_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=email.gmail_message_id,
        add_labels=["STARRED"] if new_state else None,
        remove_labels=["STARRED"] if not new_state else None,
        db=db,
    )
    email.is_starred = new_state
    email.provider_labels = labels
    await db.commit()
    return {"status": "ok", "email_id": str(email_id), "is_starred": new_state}


@router.patch("/emails/{email_id}/toggle-read")
async def toggle_read_status(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Toggles email read/unread state locally and syncs to Gmail API."""
    email = await _get_owned_email(db, account_id, email_id)

    new_unread = not email.is_unread
    labels = list(email.provider_labels or [])
    if new_unread and "UNREAD" not in labels:
        labels.append("UNREAD")
    elif not new_unread and "UNREAD" in labels:
        labels.remove("UNREAD")
    await _apply_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=email.gmail_message_id,
        add_labels=["UNREAD"] if new_unread else None,
        remove_labels=["UNREAD"] if not new_unread else None,
        db=db,
    )
    email.is_unread = new_unread
    email.provider_labels = labels
    await db.commit()
    return {"status": "ok", "email_id": str(email_id), "is_unread": new_unread}


@router.post("/emails/{email_id}/archive")
async def archive_email(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Archives an email by removing it from the INBOX."""
    email = await _get_owned_email(db, account_id, email_id)

    labels = list(email.provider_labels or [])
    if "INBOX" in labels:
        labels.remove("INBOX")
    await _apply_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=email.gmail_message_id,
        remove_labels=["INBOX"],
        db=db,
    )
    email.provider_labels = labels
    await db.commit()
    return {"status": "ok", "email_id": str(email_id), "archived": True}


@router.post("/emails/{email_id}/trash")
async def trash_email(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Moves an email to trash."""
    email = await _get_owned_email(db, account_id, email_id)

    labels = list(email.provider_labels or [])
    if "TRASH" not in labels:
        labels.append("TRASH")
    if "INBOX" in labels:
        labels.remove("INBOX")
    await _apply_remote_gmail_labels(
        account_id=account_id,
        gmail_message_id=email.gmail_message_id,
        add_labels=["TRASH"],
        remove_labels=["INBOX"],
        db=db,
    )
    email.provider_labels = labels
    await db.commit()
    return {"status": "ok", "email_id": str(email_id), "trashed": True}


@router.get("/emails/{email_id}/summary")
async def get_email_ai_summary(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Generates on-demand smart summary and suggested reply options."""
    email = await _get_owned_email(db, account_id, email_id)

    existing_category_result = await db.execute(
        select(Email.ai_category)
        .join(GmailAccount, GmailAccount.id == Email.gmail_account_id)
        .where(
            GmailAccount.profile_id == settings.local_profile_id,
            Email.ai_category.isnot(None),
        )
        .distinct()
        .order_by(Email.ai_category)
        .limit(100)
    )
    existing_categories = [
        canonicalize_category(str(category))
        for (category,) in existing_category_result.all()
        if category
    ]
    existing_subcategory_result = await db.execute(
        select(Email.ai_category, Email.ai_subcategory)
        .join(GmailAccount, GmailAccount.id == Email.gmail_account_id)
        .where(
            GmailAccount.profile_id == settings.local_profile_id,
            Email.ai_category.isnot(None),
            Email.ai_subcategory.isnot(None),
        )
        .group_by(Email.ai_category, Email.ai_subcategory)
        .order_by(func.count(Email.id).desc())
        .limit(100)
    )
    existing_subcategories = [
        (canonicalize_category(str(category)), normalize_subcategory_slug(str(subcategory)))
        for category, subcategory in existing_subcategory_result.all()
        if category and subcategory
    ]

    # Generate or return cached analysis
    analysis = await EmailIntelligenceService.analyze_email(
        subject=email.subject,
        from_name=email.from_name,
        from_address=email.from_address,
        snippet=email.snippet,
        body_text=email.body_text,
        existing_categories=existing_categories,
        existing_subcategories=existing_subcategories,
    )

    # Cache update
    email.ai_summary = analysis["summary"]
    email.ai_category = analysis["category"]
    email.ai_subcategory = analysis["subcategory"]
    email.ai_priority = analysis["priority"]
    email.ai_intent = analysis["intent"]
    await db.commit()

    return {
        "email_id": str(email.id),
        "summary": analysis["summary"],
        "category": analysis["category"],
        "subcategory": analysis["subcategory"],
        "priority": analysis["priority"],
        "intent": analysis["intent"],
        "suggested_replies": analysis["suggested_replies"],
    }


@router.get("/emails", response_model=list[EmailListItem])
async def list_emails(
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    unread_only: bool = Query(False),
    read_only: bool = Query(False),
    urgent_only: bool = Query(False),
    reply_soon_only: bool = Query(False),
    action_required_only: bool = Query(False),
    q: str | None = Query(None, max_length=200),
    category: str | None = Query(None, max_length=100),
    subcategory: str | None = Query(None, max_length=100),
    db: AsyncSession = Depends(get_db),
) -> list[EmailListItem]:
    """Lists emails strictly scoped to the explicitly selected account."""
    if await get_profile_account(db, account_id) is None:
        return []
    return await _list_filtered_emails(
        db=db,
        account_ids=[account_id],
        limit=limit,
        offset=offset,
        unread_only=unread_only,
        read_only=read_only,
        urgent_only=urgent_only,
        reply_soon_only=reply_soon_only,
        action_required_only=action_required_only,
        q=q,
        category=category,
        subcategory=subcategory,
    )


@router.get("/emails/{email_id}", response_model=EmailDetailResponse)
async def get_email(
    email_id: uuid.UUID,
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    db: AsyncSession = Depends(get_db),
) -> EmailDetailResponse:
    """Retrieves full email details, verifying account ownership."""
    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Email not found for the selected account.")
    repo = EmailRepository(db)
    email = await repo.get_email_by_id(account_id=account_id, email_id=email_id)

    # Dynamic contextual quick reply recommendations based on email classification and intent
    if email.ai_category == "finance_and_billing":
        suggested_replies = [
            "Invoice received and forwarded for processing.",
            "Payment scheduled. Thank you!",
            "Could you please share the updated itemized receipt?",
        ]
    elif email.ai_category == "career_and_professional":
        suggested_replies = [
            "Thank you for reaching out. I would be happy to discuss further.",
            "I have confirmed my availability and look forward to speaking.",
            "Could you share a brief overview of the role and timeline?",
        ]
    elif email.ai_category == "development_and_projects":
        suggested_replies = [
            "Reviewed the changes and approved.",
            "I will test this build locally and follow up with results.",
            "Left detailed feedback in the review comments.",
        ]
    elif email.needs_reply_soon or email.is_urgent:
        suggested_replies = [
            "On it right now. Will follow up shortly.",
            "Acknowledged. I'll have this finalized by EOD.",
            "Received. Let's schedule a quick sync to align.",
        ]
    else:
        suggested_replies = [
            "Thank you for the update. I'll review and follow up.",
            "Received and confirmed. Thank you!",
            "Could you please provide a few more details on this?",
        ]

    return EmailDetailResponse(
        id=str(email.id),
        gmail_account_id=str(email.gmail_account_id),
        thread_id=str(email.thread_id),
        from_name=email.from_name,
        from_address=email.from_address,
        subject=email.subject,
        snippet=email.snippet,
        internal_date=_format_utc_iso(email.internal_date),
        is_unread=email.is_unread,
        is_starred=email.is_starred,
        provider_labels=email.provider_labels or [],
        ai_category=email.ai_category,
        ai_subcategory=email.ai_subcategory,
        ai_priority=email.ai_priority,
        ai_intent=email.ai_intent,
        ai_summary=email.ai_summary,
        is_urgent=email.is_urgent,
        needs_reply_soon=email.needs_reply_soon,
        is_action_required=email.is_action_required,
        body_text=email.body_text,
        body_html_sanitized=email.body_html_sanitized,
        recipients=[
            {
                "type": r.recipient_type,
                "name": r.display_name,
                "address": r.email_address,
            }
            for r in email.recipients
        ],
        attachments=[
            {
                "id": str(a.id),
                "filename": a.filename,
                "mime_type": a.mime_type,
                "size_bytes": a.size_bytes,
                "download_status": a.download_status,
                "is_cached": a.download_status == "downloaded" and bool(a.local_storage_ref),
            }
            for a in email.attachments
        ],
        suggested_replies=suggested_replies,
    )


@router.get("/threads/{thread_id}", response_model=ThreadResponse)
async def get_thread(
    thread_id: str,
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    db: AsyncSession = Depends(get_db),
) -> ThreadResponse:
    """Retrieves thread conversation history scoped to account."""
    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Thread not found for the selected account.")
    repo = EmailRepository(db)
    thread = await repo.get_thread_by_id(account_id=account_id, thread_id=thread_id)
    return ThreadResponse(
        id=str(thread.id),
        gmail_thread_id=thread.gmail_thread_id,
        subject_normalized=thread.subject_normalized,
        messages=[
            ThreadMessageItem(
                id=str(m.id),
                gmail_account_id=str(m.gmail_account_id),
                thread_id=str(m.thread_id),
                from_name=m.from_name,
                from_address=m.from_address,
                subject=m.subject,
                snippet=m.snippet,
                internal_date=_format_utc_iso(m.internal_date),
                is_unread=m.is_unread,
                is_starred=m.is_starred,
                provider_labels=m.provider_labels,
                ai_category=m.ai_category,
                ai_subcategory=m.ai_subcategory,
                ai_priority=m.ai_priority,
                ai_intent=m.ai_intent,
                ai_summary=m.ai_summary,
                is_urgent=bool(m.is_urgent),
                needs_reply_soon=bool(m.needs_reply_soon),
                is_action_required=bool(m.is_action_required),
                body_text=m.body_text,
                body_html_sanitized=m.body_html_sanitized,
                recipients=[
                    {
                        "type": r.recipient_type,
                        "name": r.display_name,
                        "address": r.email_address,
                    }
                    for r in (m.recipients or [])
                ],
                attachments=[
                    {
                        "id": str(att.id),
                        "filename": att.filename,
                        "mime_type": att.mime_type,
                        "size_bytes": att.size_bytes,
                        "download_status": att.download_status,
                        "is_cached": att.download_status == "downloaded" and bool(att.local_storage_ref),
                    }
                    for att in (m.attachments or [])
                ],
            )
            for m in thread.messages
        ],
    )


class LiveRenderResponse(BaseModel):
    email_id: str
    html_content: str
    images_loaded: int
    images_total: int
    source: str


@router.get("/emails/{email_id}/live-render", response_model=LiveRenderResponse)
async def get_live_email_render(
    email_id: uuid.UUID,
    response: Response,
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    db: AsyncSession = Depends(get_db),
) -> LiveRenderResponse:
    """Renders original email HTML with in-memory images without storing image data to disk or DB."""
    from backend.app.services.gmail.live_render import render_live_email_html

    email = await _get_owned_email(db, account_id, email_id)
    rendered = await render_live_email_html(db=db, account_id=account_id, email=email)
    response.headers["Cache-Control"] = "no-store"
    return LiveRenderResponse(**rendered)


@router.get("/emails/{email_id}/attachments/{attachment_id}/download")
async def download_email_attachment(
    email_id: uuid.UUID,
    attachment_id: uuid.UUID,
    account_id: uuid.UUID = Query(..., description="Required Gmail account ID boundary"),
    db: AsyncSession = Depends(get_db),
):
    """Downloads or streams attachment binary from disk or Gmail API with automatic caching."""
    from fastapi.responses import Response

    from backend.app.models.email import EmailAttachment
    from backend.app.services.gmail.attachment_cache import fetch_and_cache_attachment

    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Account not found.")

    email = await db.scalar(select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id))
    if not email:
        raise NotFoundError("Email not found.")

    attachment = await db.scalar(
        select(EmailAttachment).where(
            EmailAttachment.id == attachment_id,
            EmailAttachment.email_id == email_id,
        )
    )
    if not attachment:
        raise NotFoundError("Attachment not found.")

    content = await fetch_and_cache_attachment(
        account_id=account_id,
        email=email,
        attachment=attachment,
        db=db,
    )

    safe_filename = attachment.filename.replace('"', "").replace("\n", "").replace("\r", "")
    return Response(
        content=content,
        media_type=attachment.mime_type or "application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_filename}"',
        },
    )


class CalendarEventResponse(BaseModel):
    title: str
    description: str | None
    start_time: str
    end_time: str
    google_calendar_url: str
    ics_download_url: str


@router.get("/accounts/{account_id}/emails/{email_id}/calendar-event", response_model=CalendarEventResponse)
async def get_email_calendar_event(
    account_id: uuid.UUID,
    email_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> CalendarEventResponse:
    """Extracts or derives a calendar commitment from an email for Google Calendar and iCal sync."""
    import urllib.parse
    from datetime import UTC, datetime, timedelta

    from backend.app.models.tasks import ActionItem

    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Account not found.")

    email = await db.scalar(select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id))
    if not email:
        raise NotFoundError("Email not found.")

    # Check for linked task with explicit due date
    linked_task = await db.scalar(
        select(ActionItem)
        .where(
            ActionItem.source_email_id == email_id,
            ActionItem.due_at.is_not(None),
        )
        .order_by(ActionItem.created_at.desc())
    )

    now = datetime.now(UTC)
    if linked_task and linked_task.due_at:
        start_dt = linked_task.due_at
    else:
        # Default event to next business day at 10:00 AM UTC
        start_dt = now + timedelta(days=1)
        start_dt = start_dt.replace(hour=10, minute=0, second=0, microsecond=0)

    end_dt = start_dt + timedelta(hours=1)

    title = f"Follow-up: {email.subject or 'Email review'}"
    description = (
        f"Context from: {email.from_name or email.from_address}\n\n"
        f"Summary: {email.ai_summary or email.snippet or ''}\n\n"
        f"Zeny Reference ID: {email.id}"
    )

    # Format for Google Calendar (YYYYMMDDTHHMMSSZ)
    fmt = "%Y%m%dT%H%M%SZ"
    dates_param = f"{start_dt.strftime(fmt)}/{end_dt.strftime(fmt)}"
    params = {
        "action": "TEMPLATE",
        "text": title,
        "dates": dates_param,
        "details": description,
    }
    gcal_url = f"https://calendar.google.com/calendar/render?{urllib.parse.urlencode(params)}"
    ics_url = f"/api/v1/accounts/{account_id}/emails/{email_id}/calendar-event/ics"

    return CalendarEventResponse(
        title=title,
        description=description,
        start_time=start_dt.isoformat(),
        end_time=end_dt.isoformat(),
        google_calendar_url=gcal_url,
        ics_download_url=ics_url,
    )


@router.get("/accounts/{account_id}/emails/{email_id}/calendar-event/ics")
async def download_email_calendar_ics(
    account_id: uuid.UUID,
    email_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Generate an RFC-5545 calendar file for Apple Calendar, Outlook, or Thunderbird."""
    import re
    from datetime import UTC, datetime, timedelta

    from backend.app.models.tasks import ActionItem

    if await get_profile_account(db, account_id) is None:
        raise NotFoundError("Account not found.")

    email = await db.scalar(select(Email).where(Email.id == email_id, Email.gmail_account_id == account_id))
    if not email:
        raise NotFoundError("Email not found.")

    linked_task = await db.scalar(
        select(ActionItem)
        .where(
            ActionItem.source_email_id == email_id,
            ActionItem.due_at.is_not(None),
        )
        .order_by(ActionItem.created_at.desc())
    )

    now = datetime.now(UTC)
    if linked_task and linked_task.due_at:
        start_dt = linked_task.due_at
    else:
        start_dt = now + timedelta(days=1)
        start_dt = start_dt.replace(hour=10, minute=0, second=0, microsecond=0)

    end_dt = start_dt + timedelta(hours=1)
    fmt = "%Y%m%dT%H%M%SZ"

    clean_summary = re.sub(r"[\r\n]+", " ", email.subject or "Email Review").replace(";", r"\;").replace(",", r"\,")
    clean_desc = re.sub(r"[\r\n]+", r"\n", email.snippet or "Scheduled in Zeny").replace(";", r"\;").replace(",", r"\,")

    ics_body = (
        "BEGIN:VCALENDAR\r\n"
        "VERSION:2.0\r\n"
        "PRODID:-//Zeny//Zeny Desktop Mail v0.2.0//EN\r\n"
        "CALSCALE:GREGORIAN\r\n"
        "METHOD:PUBLISH\r\n"
        "BEGIN:VEVENT\r\n"
        f"UID:{email.id}@zeny.local\r\n"
        f"DTSTAMP:{now.strftime(fmt)}\r\n"
        f"DTSTART:{start_dt.strftime(fmt)}\r\n"
        f"DTEND:{end_dt.strftime(fmt)}\r\n"
        f"SUMMARY:{clean_summary}\r\n"
        f"DESCRIPTION:{clean_desc}\r\n"
        "STATUS:CONFIRMED\r\n"
        "END:VEVENT\r\n"
        "END:VCALENDAR\r\n"
    )

    return Response(
        content=ics_body.encode("utf-8"),
        media_type="text/calendar",
        headers={
            "Content-Disposition": f'attachment; filename="event_{email.id}.ics"',
        },
    )
