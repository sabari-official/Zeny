import re
import uuid
from dataclasses import dataclass

from sqlalchemy import or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.db.session import is_postgres, is_sqlite
from backend.app.models.email import Email
from backend.app.observability.logging import get_logger

logger = get_logger("services.retrieval.hybrid_search")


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


def extract_relevant_passage(body: str, query_terms: list[str], max_chars: int = 300) -> str:
    """
    Extracts the most relevant text passage around the query terms
    instead of blindly truncating from index 0.
    """
    if not body:
        return ""
    if len(body) <= max_chars:
        return body

    lower_body = body.lower()
    best_pos = -1
    for term in query_terms:
        pos = lower_body.find(term.lower())
        if pos != -1:
            best_pos = pos
            break

    if best_pos == -1 or best_pos < 80:
        return body[:max_chars].rstrip() + "..."

    # Center window around the first matching term
    start = max(0, best_pos - 60)
    first_space = body.find(" ", start)
    if first_space != -1 and first_space < best_pos:
        start = first_space + 1

    end = min(len(body), start + max_chars)
    last_space = body.rfind(" ", start, end)
    if last_space != -1 and last_space > start + 100:
        end = last_space

    prefix = "..." if start > 0 else ""
    suffix = "..." if end < len(body) else ""
    return f"{prefix}{body[start:end].strip()}{suffix}"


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

        # 1. Base query strictly enforcing account scope
        stmt = (
            select(Email)
            .where(Email.gmail_account_id.in_(account_ids))
            .order_by(Email.internal_date.desc())
        )

        # 2. Scope to specific emails or threads if requested
        if email_ids:
            stmt = stmt.where(Email.id.in_(email_ids))
        if thread_ids:
            stmt = stmt.where(Email.thread_id.in_(thread_ids))

        # 3. Clean and parse terms
        cleaned = re.sub(r"[^\w\s-]", " ", query_text)
        terms = [t.strip() for t in cleaned.split() if len(t.strip()) >= 2]

        fts_rrf_scores: dict[str, float] = {}
        vector_scores: dict[str, float] = {}
        if terms:
            try:
                if is_sqlite():
                    match_expr = " OR ".join(f'"{t}"*' for t in terms)
                    fts_query = text(
                        "SELECT email_id FROM emails_fts WHERE emails_fts MATCH :expr LIMIT 50"
                    )
                    fts_res = await session.execute(fts_query, {"expr": match_expr})
                    for rank_idx, row in enumerate(fts_res.fetchall()):
                        fts_rrf_scores[str(row[0])] = 1.0 / (60.0 + rank_idx)
                elif is_postgres():
                    pg_query_str = " ".join(terms)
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
            except Exception as fts_err:
                logger.warning("hybrid_search_fts_error", error=str(fts_err))

            # Query vector embeddings if available in DB
            if len(query_text.strip()) >= 3:
                try:
                    import math
                    from backend.app.core.config import settings
                    from backend.app.models.ai import EmailEmbedding
                    from backend.app.services.ai.ollama_adapter import OllamaService

                    if await OllamaService.check_reachability(settings.ollama_base_url):
                        q_vec = await OllamaService.generate_embedding(
                            text=query_text.strip(),
                            model=settings.ollama_embedding_model,
                            base_url=settings.ollama_base_url,
                        )
                        if q_vec:
                            q_norm = math.sqrt(sum(x * x for x in q_vec)) or 1.0
                            emb_stmt = select(EmailEmbedding).where(
                                EmailEmbedding.gmail_account_id.in_(account_ids)
                            )
                            if email_ids:
                                emb_stmt = emb_stmt.where(EmailEmbedding.email_id.in_(email_ids))
                            emb_res = await session.execute(emb_stmt)
                            for emb in emb_res.scalars().all():
                                doc_vec = emb.embedding_data
                                if doc_vec and isinstance(doc_vec, list) and len(doc_vec) == len(q_vec):
                                    dot = sum(a * b for a, b in zip(q_vec, doc_vec))
                                    doc_norm = math.sqrt(sum(x * x for x in doc_vec)) or 1.0
                                    cos_sim = dot / (q_norm * doc_norm)
                                    if cos_sim > 0.35:
                                        vector_scores[str(emb.email_id)] = cos_sim
                except Exception as emb_err:
                    logger.debug("vector_similarity_lookup_skipped", error=str(emb_err))

            lexical_filters = []
            for t in terms:
                pattern = f"%{t}%"
                lexical_filters.append(
                    or_(
                        Email.subject.ilike(pattern),
                        Email.body_text.ilike(pattern),
                        Email.from_name.ilike(pattern),
                        Email.from_address.ilike(pattern),
                    )
                )
            stmt = stmt.where(or_(*lexical_filters))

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
        indexed_subq = select(EmailEmbedding.email_id).where(
            EmailEmbedding.gmail_account_id.in_(account_ids)
        )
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
            text_to_embed = f"Subject: {email.subject or ''}\n\n{(email.body_text or email.snippet or '')[:1000]}"
            try:
                vec = await OllamaService.generate_embedding(
                    text=text_to_embed,
                    model=settings.ollama_embedding_model,
                    base_url=settings.ollama_base_url,
                )
                if vec:
                    emb = EmailEmbedding(
                        gmail_account_id=email.gmail_account_id,
                        email_id=email.id,
                        model_id=settings.ollama_embedding_model,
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
