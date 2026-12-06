import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.jobs.state_machine import transition_job_status
from backend.app.models.email import Email, EmailAttachment, EmailRecipient, EmailThread
from backend.app.models.jobs import ProcessingJob
from backend.app.models.tasks import ActionItem
from backend.app.observability.logging import get_logger
from backend.app.services.gmail.parser import compute_content_hash

logger = get_logger("services.sync")


async def ingest_email_record(
    session: AsyncSession,
    account_id: uuid.UUID,
    gmail_message_id: str,
    gmail_thread_id: str,
    internal_date: datetime,
    from_name: str,
    from_address: str,
    subject: str,
    snippet: str,
    body_text: str,
    body_html_sanitized: str,
    provider_labels: list[str],
    recipients: list[dict[str, str]],
    attachments: list[dict[str, Any]],
) -> Email:
    """
    Idempotently ingests or updates an email and its parent thread,
    strictly binding it to account_id.
    """
    # 1. Upsert thread
    thread_stmt = select(EmailThread).where(
        EmailThread.gmail_account_id == account_id,
        EmailThread.gmail_thread_id == gmail_thread_id,
    )
    thread_res = await session.execute(thread_stmt)
    thread = thread_res.scalar_one_or_none()
    if not thread:
        thread = EmailThread(
            gmail_account_id=account_id,
            gmail_thread_id=gmail_thread_id,
            subject_normalized=subject.strip(),
            last_message_at=internal_date,
        )
        session.add(thread)
        await session.flush()
    else:
        stored_last_message = thread.last_message_at
        if stored_last_message and stored_last_message.tzinfo is None:
            stored_last_message = stored_last_message.replace(tzinfo=UTC)
        normalized_internal_date = internal_date
        if normalized_internal_date.tzinfo is None:
            normalized_internal_date = normalized_internal_date.replace(tzinfo=UTC)
        if not stored_last_message or normalized_internal_date > stored_last_message:
            thread.last_message_at = internal_date
            thread.subject_normalized = subject.strip()

    # 2. Check if email already exists
    email_stmt = (
        select(Email)
        .where(
            Email.gmail_account_id == account_id,
            Email.gmail_message_id == gmail_message_id,
        )
        .options(selectinload(Email.recipients), selectinload(Email.attachments))
    )
    email_res = await session.execute(email_stmt)
    existing_email = email_res.scalar_one_or_none()

    content_hash = compute_content_hash(from_address, subject, body_text, internal_date.isoformat())

    from backend.app.services.ai.email_intelligence import EmailIntelligenceService

    intel = EmailIntelligenceService._heuristic_fallback(
        subject=subject,
        from_address=from_address,
        snippet=snippet,
        body_text=body_text,
    )

    if existing_email:
        existing_email.thread_id = thread.id
        existing_email.internal_date = internal_date
        existing_email.from_name = from_name
        existing_email.from_address = from_address
        existing_email.subject = subject
        existing_email.snippet = snippet
        existing_email.body_text = body_text
        existing_email.body_html_sanitized = body_html_sanitized
        existing_email.provider_labels = provider_labels
        existing_email.is_unread = "UNREAD" in provider_labels
        existing_email.is_starred = "STARRED" in provider_labels
        existing_email.content_hash = content_hash
        # Preserve AI enrichment if already completed by the worker
        if not existing_email.ai_enriched_at:
            existing_email.ai_category = intel["category"]
            existing_email.ai_subcategory = intel["subcategory"]
            existing_email.ai_priority = intel["priority"]
            existing_email.ai_intent = intel["intent"]
            existing_email.ai_summary = intel["summary"]
            existing_email.is_urgent = intel["is_urgent"]
            existing_email.needs_reply_soon = intel["needs_reply_soon"]
            existing_email.is_action_required = intel["is_action_required"]
        existing_email.recipients = [
            EmailRecipient(
                recipient_type=r.get("type", "to"),
                display_name=r.get("name"),
                email_address=r.get("address", ""),
            )
            for r in recipients
            if r.get("address")
        ]
        existing_email.attachments = [
            EmailAttachment(
                gmail_attachment_id=a.get("gmail_attachment_id", ""),
                filename=a.get("filename", "untitled"),
                mime_type=a.get("mime_type", "application/octet-stream"),
                size_bytes=a.get("size_bytes", 0),
            )
            for a in attachments
        ]
        if not existing_email.ai_enriched_at:
            try:
                from backend.app.services.ai.enrichment_worker import enqueue_email_for_enrichment

                enqueue_email_for_enrichment(existing_email.id)
            except Exception:
                pass
        return existing_email

    # 3. Create new email
    new_email = Email(
        gmail_account_id=account_id,
        thread_id=thread.id,
        gmail_message_id=gmail_message_id,
        internal_date=internal_date,
        from_name=from_name,
        from_address=from_address,
        subject=subject,
        snippet=snippet,
        body_text=body_text,
        body_html_sanitized=body_html_sanitized,
        provider_labels=provider_labels,
        is_unread="UNREAD" in provider_labels,
        is_starred="STARRED" in provider_labels,
        content_hash=content_hash,
        ai_category=(intel.get("category") or "personal_and_social")[:50],
        ai_subcategory=(intel.get("subcategory") or "direct_correspondence")[:50],
        ai_priority=(intel.get("priority") or "normal")[:20],
        ai_intent=(intel.get("intent") or "")[:250],
        ai_summary=intel.get("summary"),
        is_urgent=intel["is_urgent"],
        needs_reply_soon=intel["needs_reply_soon"],
        is_action_required=intel["is_action_required"],
    )
    session.add(new_email)
    await session.flush()

    # 4. Attach recipients
    for r in recipients:
        rec = EmailRecipient(
            email_id=new_email.id,
            recipient_type=r.get("type", "to"),
            display_name=r.get("name"),
            email_address=r.get("address", ""),
        )
        session.add(rec)

    # 5. Attach attachments metadata
    for a in attachments:
        att = EmailAttachment(
            email_id=new_email.id,
            gmail_attachment_id=a.get("gmail_attachment_id", ""),
            filename=a.get("filename", "untitled"),
            mime_type=a.get("mime_type", "application/octet-stream"),
            size_bytes=a.get("size_bytes", 0),
        )
        session.add(att)

    # 6. Extract action candidates if action signals are detected
    if new_email.is_action_required or new_email.is_urgent or new_email.needs_reply_soon:
        try:
            from backend.app.models.account import GmailAccount
            from backend.app.services.tasks.extractor import TaskExtractionService

            acc = await session.get(GmailAccount, account_id)
            if acc:
                proposals = TaskExtractionService.extract_from_email(new_email)
                for prop in proposals[:3]:  # Limit to top 3 evidence-grounded proposals per email
                    existing_task = await session.scalar(
                        select(ActionItem).where(
                            ActionItem.source_email_id == new_email.id,
                            ActionItem.title == prop.title,
                        )
                    )
                    if not existing_task:
                        action_item = TaskExtractionService.to_action_item_model(
                            proposal=prop,
                            user_id=acc.user_id,
                            gmail_account_id=account_id,
                        )
                        session.add(action_item)
        except Exception as task_err:
            logger.warning("task_extraction_on_ingest_failed", error=str(task_err))

    try:
        from backend.app.services.ai.enrichment_worker import enqueue_email_for_enrichment

        enqueue_email_for_enrichment(new_email.id)
    except Exception:
        pass

    return new_email


async def execute_manual_import_job(
    session: AsyncSession,
    job: ProcessingJob,
    raw_messages_data: list[dict[str, Any]],
) -> ProcessingJob:
    """
    Processes an explicit user-initiated historical import job.
    Supports cooperative cancellation and safe progress updates.
    """
    job = await transition_job_status(session, job, "running")
    total = len(raw_messages_data)
    job.progress_total = total

    for index, msg in enumerate(raw_messages_data):
        # Cooperative cancellation check
        if job.cancel_requested_at:
            return await transition_job_status(
                session, job, "cancelled", safe_error_message="User requested cancellation"
            )

        if job.gmail_account_id:
            await ingest_email_record(
                session=session,
                account_id=job.gmail_account_id,
                gmail_message_id=msg["gmail_message_id"],
                gmail_thread_id=msg["gmail_thread_id"],
                internal_date=msg.get("internal_date", datetime.now(UTC)),
                from_name=msg.get("from_name", ""),
                from_address=msg.get("from_address", ""),
                subject=msg.get("subject", ""),
                snippet=msg.get("snippet", ""),
                body_text=msg.get("body_text", ""),
                body_html_sanitized=msg.get("body_html_sanitized", ""),
                provider_labels=msg.get("provider_labels", []),
                recipients=msg.get("recipients", []),
                attachments=msg.get("attachments", []),
            )

        job.progress_current = index + 1
        if index % 10 == 0:
            await session.commit()

    await session.commit()
    return await transition_job_status(session, job, "completed")
