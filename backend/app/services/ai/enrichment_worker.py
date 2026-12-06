"""Asynchronous Background AI Enrichment Worker.

Continuously and safely enriches newly ingested emails with:
1. Real semantic categorization & subcategories.
2. 2-3 bullet executive TL;DR summaries.
3. Priority, urgency, and action indicators.
4. Real vector embeddings (nomic-embed-text via Ollama).
5. Automatic task candidates for action-required items.

Decouples ingestion from AI latency so sync remains instantaneous.
"""

import asyncio
import uuid
from datetime import UTC, datetime

import psutil
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.core.config import settings
from backend.app.db.session import async_session_maker
from backend.app.models.ai import EmailEmbedding
from backend.app.models.email import Email
from backend.app.observability.logging import get_logger
from backend.app.services.ai.email_intelligence import (
    EmailIntelligenceService,
    canonicalize_category,
    normalize_subcategory_slug,
)
from backend.app.services.ai.model_assignments import get_assigned_model
from backend.app.services.ai.ollama_adapter import OllamaService
from backend.app.services.tasks.extractor import TaskExtractionService

logger = get_logger("zeny.ai.worker")

# Thread-safe in-memory task queue
_enrichment_queue: asyncio.Queue[uuid.UUID] = asyncio.Queue()
_worker_task: asyncio.Task | None = None
_is_running = False


def enqueue_email_for_enrichment(email_id: uuid.UUID) -> None:
    """Enqueues an email ID for background asynchronous AI processing."""
    try:
        _enrichment_queue.put_nowait(email_id)
    except Exception as e:
        logger.warning("failed_to_enqueue_email_for_enrichment", email_id=str(email_id), error=str(e))


async def start_enrichment_worker() -> None:
    """Starts the background worker task and schedules backfill of un-enriched mail."""
    global _worker_task, _is_running
    if _worker_task and not _worker_task.done():
        return

    _is_running = True
    _worker_task = asyncio.create_task(_worker_loop(), name="zeny-ai-enrichment-worker")
    logger.info("ai_enrichment_worker_started")

    # Keep first-run background work small so startup does not compete with the user.
    asyncio.create_task(_backfill_unprocessed_emails())


async def stop_enrichment_worker() -> None:
    """Gracefully halts the background AI worker on app shutdown."""
    global _is_running, _worker_task
    _is_running = False
    if _worker_task and not _worker_task.done():
        _worker_task.cancel()
        try:
            await _worker_task
        except asyncio.CancelledError:
            pass
    logger.info("ai_enrichment_worker_stopped")


async def _backfill_unprocessed_emails() -> None:
    """Finds emails missing AI enrichment and queues them up."""
    await asyncio.sleep(8.0)
    if not _is_running:
        return
    try:
        async with async_session_maker() as session:
            stmt = select(Email.id).where(Email.ai_enriched_at.is_(None)).order_by(Email.internal_date.desc()).limit(5)
            res = await session.execute(stmt)
            for (email_id,) in res.all():
                enqueue_email_for_enrichment(email_id)
    except Exception as e:
        logger.warning("ai_enrichment_backfill_failed", error=str(e))


async def _wait_for_interactive_idle() -> None:
    """Yields background enrichment while interactive AI calls or Ollama inference run."""
    waited = 0
    while _is_running and waited < 60 and (OllamaService.has_interactive_waiters() or OllamaService.is_busy()):
        await asyncio.sleep(1.0)
        waited += 1


async def _worker_loop() -> None:
    """Continuous low-priority background worker processing micro-batches."""
    while _is_running:
        try:
            # Run one message at a time to limit local AI and disk pressure.
            email_id = await _enrichment_queue.get()
            batch = [email_id]

            await _wait_for_laptop_headroom()
            await _wait_for_interactive_idle()
            await _process_batch(batch)
            await asyncio.sleep(2.0)

            for _ in batch:
                _enrichment_queue.task_done()

            # Give the laptop time to recover between local AI requests.
            await asyncio.sleep(2.0)
        except asyncio.CancelledError:
            break
        except Exception as err:
            logger.error("ai_enrichment_worker_loop_error", error=str(err))
            await asyncio.sleep(2.0)


async def _wait_for_laptop_headroom() -> None:
    """Pause background AI while Windows is under heavy CPU or memory pressure."""
    while _is_running:
        cpu_percent, memory_percent = await asyncio.to_thread(
            lambda: (psutil.cpu_percent(interval=0.5), psutil.virtual_memory().percent)
        )
        if cpu_percent < 75 and memory_percent < 88:
            return
        logger.debug(
            "ai_enrichment_waiting_for_laptop",
            cpu_percent=cpu_percent,
            memory_percent=memory_percent,
        )
        await asyncio.sleep(5.0)


async def _process_batch(
    email_ids: list[uuid.UUID],
    db_session: AsyncSession | None = None,
) -> None:
    """Processes a micro-batch of emails within a single session."""
    if not email_ids:
        return

    async def _execute_enrichment(session: AsyncSession) -> None:
        stmt = select(Email).where(Email.id.in_(email_ids)).options(selectinload(Email.recipients))
        res = await session.execute(stmt)
        emails = res.scalars().all()
        if not emails:
            return

        from backend.app.models.account import GmailAccount

        categories_stmt = (
            select(Email.ai_category)
            .join(GmailAccount, GmailAccount.id == Email.gmail_account_id)
            .where(
                GmailAccount.profile_id == settings.local_profile_id,
                Email.ai_category.is_not(None),
            )
            .distinct()
            .order_by(Email.ai_category)
            .limit(100)
        )
        categories_result = await session.execute(categories_stmt)
        existing_categories = [
            canonicalize_category(str(category)) for (category,) in categories_result.all() if category
        ]

        taxonomy_stmt = (
            select(Email.ai_category, Email.ai_subcategory)
            .join(GmailAccount, GmailAccount.id == Email.gmail_account_id)
            .where(
                GmailAccount.profile_id == settings.local_profile_id,
                Email.ai_category.is_not(None),
                Email.ai_subcategory.is_not(None),
            )
            .group_by(Email.ai_category, Email.ai_subcategory)
            .order_by(func.count(Email.id).desc())
            .limit(100)
        )
        taxonomy_result = await session.execute(taxonomy_stmt)
        existing_subcategories = [
            (canonicalize_category(str(category)), normalize_subcategory_slug(str(subcategory)))
            for category, subcategory in taxonomy_result.all()
            if category and subcategory
        ]

        # Check if local Ollama or cloud Gemini is reachable
        ollama_ready = await OllamaService.check_reachability(settings.ollama_base_url)
        # Background enrichment must never send mailbox content to a cloud
        # provider. Cloud models are used only by requests that explicitly
        # select an online model in the desktop app.
        cloud_ready = False

        for email in emails:
            use_cloud = cloud_ready and not EmailIntelligenceService.is_cloud_rate_limited()

            # Guard against local CPU exhaustion during large batch ingestion:
            # If cloud is not configured and email already has valid category heuristics,
            # only run heavy local Ollama on unread or priority emails.
            if not use_cloud and not email.is_unread and not email.is_urgent and email.ai_category:
                email.ai_enriched_at = datetime.now(UTC)
                continue

            # 1. Semantic Analysis
            analysis = await EmailIntelligenceService.analyze_email(
                subject=email.subject,
                from_name=email.from_name,
                from_address=email.from_address,
                snippet=email.snippet,
                body_text=email.body_text,
                prefer_cloud=use_cloud,
                priority=False,
                existing_categories=existing_categories,
                existing_subcategories=existing_subcategories,
            )

            # Defensive sanitization before writing to SQLite/PostgreSQL
            email.ai_category = str(analysis.get("category") or email.ai_category or "personal_and_social")[:50]
            email.ai_subcategory = str(analysis.get("subcategory") or email.ai_subcategory or "general")[:50]
            email.ai_priority = str(analysis.get("priority") or email.ai_priority or "normal")[:20]

            raw_intent = analysis.get("intent", email.ai_intent)
            if isinstance(raw_intent, list):
                email.ai_intent = " ".join(str(i).strip() for i in raw_intent)[:255]
            elif raw_intent is not None:
                email.ai_intent = str(raw_intent)[:255]

            raw_summary = analysis.get("summary", email.ai_summary)
            if isinstance(raw_summary, list):
                email.ai_summary = "\n• " + "\n• ".join(str(i).strip() for i in raw_summary if i)
            elif raw_summary is not None:
                email.ai_summary = str(raw_summary)

            email.is_urgent = bool(analysis.get("is_urgent", False))
            email.needs_reply_soon = bool(analysis.get("needs_reply_soon", False))
            email.is_action_required = bool(analysis.get("is_action_required", False))
            email.ai_enriched_at = datetime.now(UTC)
            email.ai_confidence = 0.92 if (ollama_ready or cloud_ready) else 0.65

            # 2. Embed unread or priority emails to limit local CPU use.
            if (
                ollama_ready
                and not OllamaService.has_interactive_waiters()
                and not OllamaService.is_busy()
                and (email.is_unread or email.is_urgent or email.needs_reply_soon)
            ):
                try:
                    embed_text = f"{email.subject or ''}\n{email.snippet or (email.body_text or '')[:400]}"
                    if embed_text.strip():
                        vec = await OllamaService.generate_embedding(
                            text=embed_text.strip(),
                            model=get_assigned_model("embedding_model"),
                            base_url=settings.ollama_base_url,
                            skip_if_busy=True,
                        )
                        if vec:
                            # Upsert embedding
                            existing_emb = await session.scalar(
                                select(EmailEmbedding).where(EmailEmbedding.email_id == email.id)
                            )
                            if existing_emb:
                                existing_emb.embedding_data = vec
                                existing_emb.dimensions = len(vec)
                            else:
                                session.add(
                                    EmailEmbedding(
                                        gmail_account_id=email.gmail_account_id,
                                        email_id=email.id,
                                        model_id=get_assigned_model("embedding_model"),
                                        dimensions=len(vec),
                                        embedding_data=vec,
                                        content_hash=email.content_hash or "v1",
                                    )
                                )
                except Exception as emb_e:
                    logger.warning("email_embedding_failed", email_id=str(email.id), error=str(emb_e))

            # 3. Task Extraction for urgent/action emails
            if email.is_action_required or email.is_urgent or email.needs_reply_soon:
                try:
                    from backend.app.models.account import GmailAccount
                    from backend.app.models.tasks import ActionItem

                    acc = await session.scalar(select(GmailAccount).where(GmailAccount.id == email.gmail_account_id))
                    if acc and acc.user_id:
                        proposals = TaskExtractionService.extract_from_email(email)
                        for proposal in proposals:
                            existing_task = await session.scalar(
                                select(ActionItem).where(
                                    ActionItem.source_email_id == email.id,
                                    ActionItem.title == proposal.title,
                                )
                            )
                            if not existing_task:
                                item = TaskExtractionService.to_action_item_model(
                                    proposal=proposal,
                                    user_id=acc.user_id,
                                    gmail_account_id=email.gmail_account_id,
                                )
                                session.add(item)
                except Exception as task_e:
                    logger.warning("task_extraction_failed", email_id=str(email.id), error=str(task_e))

            # Respect Google AI Studio free-tier rate limits (15 RPM max)
            if use_cloud and not EmailIntelligenceService.is_cloud_rate_limited():
                await asyncio.sleep(4.0)
            else:
                await asyncio.sleep(0.05)

        await session.commit()

    try:
        if db_session is not None:
            await _execute_enrichment(db_session)
        else:
            async with async_session_maker() as session:
                await _execute_enrichment(session)
    except Exception as e:
        logger.error("ai_enrichment_process_batch_failed", error=str(e))
        if db_session is not None:
            try:
                await db_session.rollback()
            except Exception:
                pass
