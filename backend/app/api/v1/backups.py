import logging
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import NotFoundError, PolicyViolationError
from backend.app.core.ownership import get_profile_account
from backend.app.db.session import get_db
from backend.app.services.backup.manager import (
    DataRetentionService,
    RestorePreflightService,
    SQLiteExportService,
)

logger = logging.getLogger("gmail_agent.api.backups")
MAX_BACKUP_SIZE_BYTES = 1024 * 1024 * 1024

router = APIRouter(prefix="/backups", tags=["Backups"])


class BackupCreateResponse(BaseModel):
    backup_id: str
    backup_type: str
    created_at: str
    file_path: str
    file_size_bytes: int
    sha256_checksum: str
    schema_version: str
    total_records: int
    data_loss_warning: str | None


class SQLiteExportRequest(BaseModel):
    account_id: uuid.UUID | None = None
    destination_filename: str | None = Field(default=None, max_length=100)


class RestorePreviewRequest(BaseModel):
    backup_file_path: str = Field(..., min_length=1)


class RetentionPruneRequest(BaseModel):
    category: str = Field(..., description="audit_logs | assistant_conversations")
    retention_days: int = Field(..., ge=1, le=3650)


class RetentionPruneResponse(BaseModel):
    category: str
    records_pruned: int
    pruned_before: str


@router.post(
    "/sqlite-export",
    response_model=BackupCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_sqlite_export(
    payload: SQLiteExportRequest,
    db: AsyncSession = Depends(get_db),
) -> BackupCreateResponse:
    """Manually export local account data to a portable SQLite backup (FR-DATA-002)."""
    if payload.account_id:
        acct = await get_profile_account(db, payload.account_id)
        if not acct:
            raise NotFoundError("Account not found.")

    backup_dir = settings.app_data_dir / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    backup_dir = backup_dir.resolve(strict=True)

    timestamp_str = datetime.now(UTC).strftime("%Y%m%d_%H%M%S")
    fname = payload.destination_filename or f"export_{timestamp_str}.sqlite"
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}(?:\.sqlite|\.db)?", fname):
        raise PolicyViolationError("Backup filename may contain only letters, numbers, '_' or '-'.")
    if not fname.endswith((".sqlite", ".db")):
        fname += ".sqlite"

    dest_path = (backup_dir / fname).resolve(strict=False)
    if not dest_path.is_relative_to(backup_dir):
        raise PolicyViolationError(
            "Backup destination must remain inside the app backup directory."
        )

    meta = await SQLiteExportService.export_database(
        session=db,
        output_path=dest_path,
        account_id=payload.account_id,
        profile_id=settings.local_profile_id,
    )

    try:
        from backend.app.services.audit.audit_service import record_audit_event

        await record_audit_event(
            db,
            action="backup.created",
            target_type="backup",
            target_id=meta.backup_id,
            result="success",
            actor="user",
            safe_metadata={"size_bytes": meta.file_size_bytes, "total_records": meta.total_records},
        )
    except Exception:
        pass

    return BackupCreateResponse(
        backup_id=meta.backup_id,
        backup_type=meta.backup_type,
        created_at=meta.created_at,
        file_path=meta.file_path,
        file_size_bytes=meta.file_size_bytes,
        sha256_checksum=meta.sha256_checksum,
        schema_version=meta.schema_version,
        total_records=meta.total_records,
        data_loss_warning=meta.data_loss_warning,
    )


@router.post("/restore/preview")
async def preview_restore_backup(
    payload: RestorePreviewRequest,
) -> dict:
    """Preflight report validating backup file, checksum, schema, and risks (FR-DATA-004)."""
    backup_dir = (settings.app_data_dir / "backups").resolve(strict=False)
    try:
        target_path = Path(payload.backup_file_path).resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise NotFoundError("Backup file not found.") from exc
    if not target_path.is_relative_to(backup_dir) or not target_path.is_file():
        raise PolicyViolationError(
            "Restore preview accepts files only from the app backup directory."
        )
    if target_path.stat().st_size > MAX_BACKUP_SIZE_BYTES:
        raise PolicyViolationError("Backup file exceeds the 1 GiB preflight limit.")
    result = RestorePreflightService.inspect_sqlite_backup(target_path)
    return result


@router.post("/retention/prune", response_model=RetentionPruneResponse)
async def prune_retention_data(
    payload: RetentionPruneRequest,
    db: AsyncSession = Depends(get_db),
) -> RetentionPruneResponse:
    """Explicit user-initiated data retention pruning (FR-DATA-005)."""
    from datetime import timedelta

    cutoff = datetime.now(UTC) - timedelta(days=payload.retention_days)

    if payload.category == "audit_logs":
        count = await DataRetentionService.prune_audit_logs(db, cutoff, settings.local_profile_id)
    elif payload.category == "assistant_conversations":
        count = await DataRetentionService.prune_assistant_conversations(
            db, cutoff, settings.local_profile_id
        )
    else:
        raise PolicyViolationError(
            f"Invalid category '{payload.category}'. "
            "Must be 'audit_logs' or 'assistant_conversations'."
        )

    return RetentionPruneResponse(
        category=payload.category,
        records_pruned=count,
        pruned_before=cutoff.isoformat(),
    )
