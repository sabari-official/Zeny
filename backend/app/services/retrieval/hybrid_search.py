import re
import uuid
from dataclasses import dataclass

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.email import Email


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
        if terms:
            try:
                from sqlalchemy import text
                match_expr = " OR ".join(f'"{t}"*' for t in terms)
                fts_query = text(
                    "SELECT email_id FROM emails_fts WHERE emails_fts MATCH :expr LIMIT 50"
                )
                fts_res = await session.execute(fts_query, {"expr": match_expr})
                for rank_idx, row in enumerate(fts_res.fetchall()):
                    # Reciprocal Rank Fusion (RRF) score: 1 / (60 + rank)
                    fts_rrf_scores[str(row[0])] = 1.0 / (60.0 + rank_idx)
            except Exception:
                pass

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
            score = round(base_score + fts_boost, 2)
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
