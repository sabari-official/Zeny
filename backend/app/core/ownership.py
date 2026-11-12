"""Shared local-profile ownership lookups for account-bound API routes."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.account import GmailAccount


async def get_profile_account(
    session: AsyncSession,
    account_id: uuid.UUID,
    *,
    include_deleted: bool = False,
) -> GmailAccount | None:
    """Return an account only when it is owned by this desktop profile."""
    query = select(GmailAccount).where(
        GmailAccount.id == account_id,
        GmailAccount.profile_id == settings.local_profile_id,
    )
    if not include_deleted:
        query = query.where(GmailAccount.status != "deleted")
    return await session.scalar(query)
