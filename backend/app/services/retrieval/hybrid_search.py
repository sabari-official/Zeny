import re
import uuid
from dataclasses import dataclass

from sqlalchemy import or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.db.session import is_postgres, is_sqlite
from backend.app.models.email import Email
from backend.app.observability.logging import get_logger
from backend.app.services.ai.model_assignments import get_assigned_model

logger = get_logger("services.retrieval.hybrid_search")

OVERVIEW_STOP_WORDS = frozenset(
    {
        "what",
        "whats",
        "is",
        "are",
        "the",
        "my",
        "any",
        "new",
        "latest",
        "recent",
        "email",
        "emails",
        "mail",
        "mails",
        "inbox",
        "inboxes",
        "message",
        "messages",
        "today",
        "show",
        "tell",
        "me",
        "about",
        "summary",
        "summarize",
        "overview",
        "unread",
        "here",
        "have",
        "there",
        "for",
        "of",
        "in",
        "to",
        "on",
        "with",
        "from",
        "please",
        "check",
        "get",
        "give",
    }
)


@dataclass
class SearchResultItem:
    email_id: uuid.UUID
    thread_id: uuid.UUID
    account_id: uuid.UUID
    subject: str
    from_name: str
    from_address: str
    internal_date: str
    excerpt: str
    score: float


def clean_passage_text(raw: str) -> str:
    """Strips raw tracking URLs and collapses noisy whitespace for readable excerpts."""
    if not raw:
        return ""
    cleaned = re.sub(r"<(style|script)[\s\S]*?</\1>", " ", raw, flags=re.IGNORECASE)
    cleaned = re.sub(r"https?://\S+", " ", cleaned)
    cleaned = re.sub(r"\b[A-Za-z0-9_-]+=[^ \n\r\t]{18,}", " ", cleaned)
    cleaned = re.sub(r"[\u200b-\u200f\ufeff]+", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def extract_relevant_passage(body: str, query_terms: list[str] | str, max_chars: int = 300) -> str:
    """
    Extracts the most relevant text passage around the query terms
    instead of blindly truncating from index 0.
    """
    cleaned_body = clean_passage_text(body)
    if not cleaned_body:
        return ""
    if len(cleaned_body) <= max_chars:
        return cleaned_body

    terms = (
        [t for t in re.split(r"\s+", query_terms.strip()) if len(t) >= 2]
        if isinstance(query_terms, str)
        else [t for t in query_terms if isinstance(t, str) and len(t) >= 2]
    )

    lower_body = cleaned_body.lower()
    best_pos = -1
    for term in terms:
        pos = lower_body.find(term.lower())
        if pos != -1:
            best_pos = pos
            break

    if best_pos == -1 or best_pos < 80:
        return cleaned_body[:max_chars].rstrip() + "..."

    # Center window around the first matching term
    start = max(0, best_pos - 60)
    first_space = cleaned_body.find(" ", start)
    if first_space != -1 and first_space < best_pos:
        start = first_space + 1

    end = min(len(cleaned_body), start + max_chars)
    last_space = cleaned_body.rfind(" ", start, end)
    if last_space != -1 and last_space > start + 100:
        end = last_space

    prefix = "..." if start > 0 else ""
    suffix = "..." if end < len(cleaned_body) else ""
    return f"{prefix}{cleaned_body[start:end].strip()}{suffix}"


def calculate_relevance_score(
    subject: str,
    from_name: str,
    from_address: str,
    body: str,
    terms: list[str],
) -> float:
    """Calculates weighted lexical term relevance."""
    if not terms:
        return 1.0
    score = 0.0
    subj_lower = subject.lower()
    from_lower = f"{from_name} {from_address}".lower()
    body_lower = body.lower()
    for term in terms:
        t = term.lower()
        if t in subj_lower:
            score += 3.0
        if t in from_lower:
            score += 2.0
        if t in body_lower:
            score += 1.0 + min(body_lower.count(t) * 0.2, 2.0)
    return round(score, 2) if score > 0 else 1.0


class HybridRetrievalService:
    """
    Performs account-scoped hybrid search over imported emails.
    Combines SQL lexical matching with term weighting and contextual passage extraction.
    Never bypasses the account_ids boundary.
    """

    @staticmethod
    async def search_imported_emails(
        session: AsyncSession,
        account_ids: list[uuid.UUID],
        query_text: str,
        limit: int = 10,
        email_ids: list[uuid.UUID] | None = None,
        thread_ids: list[uuid.UUID] | None = None,
    ) -> list[SearchResultItem]:
        """
        Executes bounded, account-scoped retrieval.
        Never bypasses account_ids boundary.
        """
        if not account_ids:
            return []

        # Every candidate source is re-scoped by this final query.
        scoped_stmt = select(Email).where(Email.gmail_account_id.in_(account_ids))

        # 2. Scope to specific emails or threads if requested
        if email_ids:
            scoped_stmt = scoped_stmt.where(Email.id.in_(email_ids))
        if thread_ids:
            scoped_stmt = scoped_stmt.where(Email.thread_id.in_(thread_ids))

        # 3. Clean and parse terms
        cleaned = re.sub(r"[^\w\s-]", " ", query_text)
        terms = [t.strip() for t in cleaned.split() if len(t.strip()) >= 2]
        meaningful_terms = [t for t in terms if t.lower() not in OVERVIEW_STOP_WORDS]
        is_overview_query = bool(terms) and not meaningful_terms

        fts_rrf_scores: dict[str, float] = {}
        vector_scores: dict[str, float] = {}
        candidate_ids: set[uuid.UUID] = set()
        if meaningful_terms:
            try:
                if is_sqlite():
                    match_expr = " OR ".join(f'"{t}"*' for t in meaningful_terms)
                    fts_query = text("SELECT email_id FROM emails_fts WHERE emails_fts MATCH :expr LIMIT 50")
                    fts_res = await session.execute(fts_query, {"expr": match_expr})
                    for rank_idx, row in enumerate(fts_res.fetchall()):
                        fts_rrf_scores[str(row[0])] = 1.0 / (60.0 + rank_idx)
                        try:
                            candidate_ids.add(uuid.UUID(str(row[0])))
                        except ValueError:
                            continue
                elif is_postgres():
                    pg_query_str = " ".join(meaningful_terms)
                    fts_query = text(
                        """
                        SELECT id FROM emails 
                        WHERE to_tsvector('english', 
                            coalesce(subject, '') || ' ' || 
                            coalesce(body_text, '') || ' ' || 
                            coalesce(from_name, '') || ' ' || 
                            coalesce(from_address, ''))
                              @@ plainto_tsquery('english', :expr)
                        LIMIT 50
                        """
                    )
                    fts_res = await session.execute(fts_query, {"expr": pg_query_str})
                    for rank_idx, row in enumerate(fts_res.fetchall()):
                        fts_rrf_scores[str(row[0])] = 1.0 / (60.0 + rank_idx)
                        try:
                            candidate_ids.add(uuid.UUID(str(row[0])))
                        except ValueError:
                            continue
            except Exception as fts_err:
                logger.warning("hybrid_search_fts_error", error=str(fts_err))

            # Query vector embeddings if available in DB without blocking on Ollama inference
            if len(query_text.strip()) >= 3:
                try:
                    from backend.app.core.config import settings
                    from backend.app.models.ai import EmailEmbedding
                    from backend.app.services.ai.ollama_adapter import OllamaService

                    if await OllamaService.check_reachability(settings.ollama_base_url):
                        q_vec = await OllamaService.generate_embedding(
                            text=query_text.strip(),
                            model=get_assigned_model("embedding_model"),
                            base_url=settings.ollama_base_url,
                            timeout=2.5,
                            skip_if_busy=True,
                        )
                        if q_vec:
                            dimensions = len(q_vec)
                            emb_stmt = select(EmailEmbedding.email_id)
                            emb_stmt = emb_stmt.where(
                                EmailEmbedding.gmail_account_id.in_(account_ids),
                                EmailEmbedding.model_id == get_assigned_model("embedding_model"),
                                EmailEmbedding.dimensions == dimensions,
                            )
                            if email_ids:
                                emb_stmt = emb_stmt.where(EmailEmbedding.email_id.in_(email_ids))
                            if is_postgres():
                                emb_stmt = (
                                    emb_stmt.add_columns(
                                        EmailEmbedding.embedding_data.cosine_distance(q_vec).label("distance")
                                    )
                                    .order_by(text("distance ASC"))
                                    .limit(50)
                                )
                                emb_res = await session.execute(emb_stmt)
                                for email_id, distance in emb_res.all():
                                    similarity = 1.0 - float(distance)
                                    if similarity > 0.35:
                                        vector_scores[str(email_id)] = similarity
                                        candidate_ids.add(email_id)
                            elif is_sqlite():
                                # SQLite stores vectors as JSON and has no built-in ANN index.
                                # Restrict the exact scan to the newest 5,000 rows and keep
                                # only the top 50 matches in memory.
                                import heapq
                                import json
                                import math

                                recent_ids = select(Email.id).where(Email.gmail_account_id.in_(account_ids))
                                if email_ids:
                                    recent_ids = recent_ids.where(Email.id.in_(email_ids))
                                if thread_ids:
                                    recent_ids = recent_ids.where(Email.thread_id.in_(thread_ids))
                                recent_ids = recent_ids.order_by(Email.internal_date.desc()).limit(5000).subquery()
                                emb_stmt = (
                                    select(EmailEmbedding.email_id, EmailEmbedding.embedding_data)
                                    .join(recent_ids, recent_ids.c.id == EmailEmbedding.email_id)
                                    .where(
                                        EmailEmbedding.gmail_account_id.in_(account_ids),
                                        EmailEmbedding.model_id == get_assigned_model("embedding_model"),
                                        EmailEmbedding.dimensions == dimensions,
                                    )
                                )
                                q_norm = math.sqrt(sum(x * x for x in q_vec)) or 1.0
                                top_matches: list[tuple[float, str]] = []
                                async_result = await session.stream(emb_stmt.execution_options(yield_per=128))
                                async for email_id, doc_vec in async_result:
                                    if isinstance(doc_vec, str):
                                        try:
                                            doc_vec = json.loads(doc_vec)
                                        except (TypeError, ValueError):
                                            continue
                                    if not isinstance(doc_vec, list) or len(doc_vec) != dimensions:
                                        continue
                                    try:
                                        doc_norm = math.sqrt(sum(float(x) * float(x) for x in doc_vec)) or 1.0
                                        dot = sum(float(a) * float(b) for a, b in zip(q_vec, doc_vec, strict=True))
                                    except (TypeError, ValueError):
                                        continue
                                    similarity = dot / (q_norm * doc_norm)
                                    if similarity > 0.35:
                                        heapq.heappush(top_matches, (similarity, str(email_id)))
                                        if len(top_matches) > 50:
                                            heapq.heappop(top_matches)
                                for similarity, email_id in top_matches:
                                    vector_scores[email_id] = similarity
                                    candidate_ids.add(uuid.UUID(email_id))
                except Exception as emb_err:
                    logger.debug("vector_similarity_lookup_skipped", error=str(emb_err))

            lexical_filters = []
            for t in meaningful_terms:
                pattern = f"%{t}%"
                lexical_filters.append(
                    or_(
                        Email.subject.ilike(pattern),
                        Email.body_text.ilike(pattern),
                        Email.from_name.ilike(pattern),
                        Email.from_address.ilike(pattern),
                    )
                )
            lexical_stmt = (
                scoped_stmt.where(or_(*lexical_filters)).order_by(Email.internal_date.desc()).limit(limit * 3)
            )
            lexical_result = await session.execute(lexical_stmt)
            candidate_ids.update(email.id for email in lexical_result.scalars().all())

        if is_overview_query or (not candidate_ids and (email_ids or thread_ids)):
            recent_stmt = scoped_stmt.order_by(Email.internal_date.desc()).limit(limit)
            recent_result = await session.execute(recent_stmt)
            candidate_ids.update(email.id for email in recent_result.scalars().all())

        if not candidate_ids:
            return []

        stmt = scoped_stmt.where(Email.id.in_(candidate_ids)).order_by(Email.internal_date.desc())
        stmt = stmt.limit(limit * 3)
        result = await session.execute(stmt)
        emails = result.scalars().all()

        scored_results: list[SearchResultItem] = []
        for e in emails:
            subject = e.subject or "(No Subject)"
            from_name = e.from_name or ""
            from_addr = e.from_address or ""
            body = e.body_text or e.snippet or ""

            base_score = calculate_relevance_score(subject, from_name, from_addr, body, terms)
            fts_boost = fts_rrf_scores.get(str(e.id), 0.0) * 120.0
            vec_boost = vector_scores.get(str(e.id), 0.0) * 15.0
            score = round(base_score + fts_boost + vec_boost, 2)
            excerpt = extract_relevant_passage(body, terms)
            if not excerpt:
                excerpt = clean_passage_text(e.ai_summary or e.snippet or "")[:240]

            scored_results.append(
                SearchResultItem(
                    email_id=e.id,
                    thread_id=e.thread_id,
                    account_id=e.gmail_account_id,
                    subject=subject,
                    from_name=from_name,
                    from_address=from_addr,
                    internal_date=e.internal_date.isoformat(),
                    excerpt=excerpt,
                    score=score,
                )
            )

        # Rank by score descending, then by date descending
        scored_results.sort(key=lambda item: (item.score, item.internal_date), reverse=True)
        return scored_results[:limit]

    @staticmethod
    async def index_email_embeddings(
        session: AsyncSession,
        account_ids: list[uuid.UUID],
        limit: int = 50,
    ) -> int:
        """Indexes un-embedded emails into EmailEmbedding vector store using Ollama."""
        from backend.app.core.config import settings
        from backend.app.models.ai import EmailEmbedding
        from backend.app.services.ai.ollama_adapter import OllamaService

        if not await OllamaService.check_reachability(settings.ollama_base_url):
            return 0

        # Find emails without embeddings
        indexed_subq = select(EmailEmbedding.email_id).where(EmailEmbedding.gmail_account_id.in_(account_ids))
        unindexed_stmt = (
            select(Email)
            .where(
                Email.gmail_account_id.in_(account_ids),
                Email.id.not_in(indexed_subq),
            )
            .limit(limit)
        )
        emails_to_index = (await session.execute(unindexed_stmt)).scalars().all()
        indexed_count = 0
        for email in emails_to_index:
            content = (email.body_text or email.snippet or "")[:1000]
            text_to_embed = f"Subject: {email.subject or ''}\n\n{content}"
            try:
                vec = await OllamaService.generate_embedding(
                    text=text_to_embed,
                    model=get_assigned_model("embedding_model"),
                    base_url=settings.ollama_base_url,
                )
                if vec:
                    emb = EmailEmbedding(
                        gmail_account_id=email.gmail_account_id,
                        email_id=email.id,
                        model_id=get_assigned_model("embedding_model"),
                        dimensions=len(vec),
                        embedding_data=vec,
                        content_hash=email.content_hash or "v1",
                    )
                    session.add(emb)
                    indexed_count += 1
            except Exception:
                break

        if indexed_count > 0:
            await session.commit()
        return indexed_count
