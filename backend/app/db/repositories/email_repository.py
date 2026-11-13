import re
import uuid
from collections.abc import Sequence

from sqlalchemy import or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.core.errors import NotFoundError
from backend.app.models.email import Email, EmailThread


class EmailRepository:
    """
    Repository for email data.
    Non-negotiable requirement: EVERY query strictly enforces the account boundary.
    """

    def __init__(self, session: AsyncSession):
        self.session = session

    async def list_emails(
        self,
        account_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
        unread_only: bool = False,
        search_query: str | None = None,
    ) -> Sequence[Email]:
        """Fetches paginated emails strictly scoped to the specified Gmail account."""
        query = (
            select(Email)
            .where(Email.gmail_account_id == account_id)
            .order_by(Email.internal_date.desc())
            .limit(min(limit, 100))
            .offset(offset)
        )
        if unread_only:
            query = query.where(Email.is_unread.is_(True))
        if search_query:
            escaped = search_query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            pattern = f"%{escaped}%"
            lexical_filters = [
                Email.subject.ilike(pattern, escape="\\"),
                Email.from_name.ilike(pattern, escape="\\"),
                Email.from_address.ilike(pattern, escape="\\"),
                Email.snippet.ilike(pattern, escape="\\"),
                Email.body_text.ilike(pattern, escape="\\"),
            ]
            matching_uuids: list[uuid.UUID] = []
            clean_q = re.sub(r"[^\w\s]", "", search_query.strip())
            if clean_q:
                from backend.app.db.session import is_postgres, is_sqlite
                words = [w for w in clean_q.split() if w]
                try:
                    if is_sqlite() and words:
                        match_expr = " AND ".join(f'"{word}"*' for word in words)
                        fts_res = await self.session.execute(
                            text("SELECT email_id FROM emails_fts WHERE emails_fts MATCH :match_expr LIMIT 200"),
                            {"match_expr": match_expr},
                        )
                        for row in fts_res.fetchall():
                            try:
                                matching_uuids.append(uuid.UUID(str(row[0])))
                            except Exception:
                                pass
                    elif is_postgres() and words:
                        fts_res = await self.session.execute(
                            text(
                                """
                                SELECT id FROM emails 
                                WHERE to_tsvector('english', 
                                    coalesce(subject, '') || ' ' || 
                                    coalesce(body_text, '') || ' ' || 
                                    coalesce(from_name, '') || ' ' || 
                                    coalesce(from_address, ''))
                                      @@ plainto_tsquery('english', :match_expr)
                                LIMIT 200
                                """
                            ),
                            {"match_expr": clean_q},
                        )
                        for row in fts_res.fetchall():
                            try:
                                matching_uuids.append(uuid.UUID(str(row[0])))
                            except Exception:
                                pass
                except Exception:
                    pass

            if matching_uuids:
                query = query.where(or_(Email.id.in_(matching_uuids), *lexical_filters))
            else:
                query = query.where(or_(*lexical_filters))

        result = await self.session.execute(query)
        return result.scalars().all()

    async def get_email_by_id(
        self,
        account_id: uuid.UUID,
        email_id: uuid.UUID,
    ) -> Email:
        """Retrieves a single email message, verifying account ownership."""
        query = (
            select(Email)
            .options(selectinload(Email.recipients), selectinload(Email.attachments))
            .where(Email.id == email_id, Email.gmail_account_id == account_id)
        )
        result = await self.session.execute(query)
        email = result.scalar_one_or_none()
        if not email:
            raise NotFoundError(f"Email '{email_id}' not found for account '{account_id}'")
        return email

    async def get_thread_by_id(
        self,
        account_id: uuid.UUID,
        thread_id: uuid.UUID | str,
    ) -> EmailThread:
        """Retrieves an email thread and its messages, verifying account ownership."""
        is_uuid = False
        parsed_uuid = None
        if isinstance(thread_id, uuid.UUID):
            parsed_uuid = thread_id
            is_uuid = True
        elif isinstance(thread_id, str):
            try:
                parsed_uuid = uuid.UUID(thread_id)
                is_uuid = True
            except ValueError:
                is_uuid = False

        if is_uuid and parsed_uuid:
            condition = or_(EmailThread.id == parsed_uuid, EmailThread.gmail_thread_id == str(thread_id))
        else:
            condition = (EmailThread.gmail_thread_id == str(thread_id))

        query = (
            select(EmailThread)
            .options(
                selectinload(EmailThread.messages).selectinload(Email.recipients),
                selectinload(EmailThread.messages).selectinload(Email.attachments),
            )
            .where(condition, EmailThread.gmail_account_id == account_id)
        )
        result = await self.session.execute(query)
        thread = result.scalar_one_or_none()
        if not thread:
            raise NotFoundError(f"Thread '{thread_id}' not found for account '{account_id}'")
        return thread
