import hashlib
import json
import logging
import re
import sqlite3
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import CursorResult, delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import AppError, NotFoundError
from backend.app.models.account import GmailAccount
from backend.app.models.ai import AssistantConversation, EmailEmbedding
from backend.app.models.audit import AuditEvent
from backend.app.models.email import Email, EmailThread
from backend.app.models.tasks import ActionItem

logger = logging.getLogger("gmail_agent.backup")


@dataclass
class BackupMetadata:
    backup_id: str
    backup_type: str  # "postgres" | "sqlite_export"
    created_at: str
    file_path: str
    file_size_bytes: int
    sha256_checksum: str
    schema_version: str
    total_records: int
    data_loss_warning: str | None = None


def compute_file_sha256(file_path: Path) -> str:
    """Compute cryptographic SHA-256 hash of a backup file."""
    hasher = hashlib.sha256()
    with open(file_path, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    return hasher.hexdigest()


class SQLiteExportService:
    """Creates a portable SQLite secondary backup of user emails and tasks.

    Explicitly maps models and warns that vector indexes and native PG types
    are simplified into portable SQLite tables.
    """

    @staticmethod
    async def export_database(
        session: AsyncSession,
        output_path: Path,
        account_id: uuid.UUID | None = None,
        profile_id: uuid.UUID | None = None,
    ) -> BackupMetadata:
        """Export accounts, threads, emails, and tasks into a portable SQLite DB."""
        output_path.parent.mkdir(parents=True, exist_ok=True)
        manifest_path = output_path.with_suffix(".json")
        output_reserved = False
        try:
            with open(output_path, "xb"):
                pass
            output_reserved = True
            with open(manifest_path, "xb"):
                pass
        except FileExistsError as exc:
            if output_reserved:
                output_path.unlink(missing_ok=True)
            raise AppError(
                "BACKUP_ALREADY_EXISTS",
                "A backup with this name already exists. Choose a new filename.",
                status_code=409,
            ) from exc

        conn = sqlite3.connect(str(output_path))
        try:
            cursor = conn.cursor()

            # Build schema
            cursor.execute(
                """
                CREATE TABLE metadata (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
            """
            )
            cursor.execute(
                """
                CREATE TABLE accounts (
                    id TEXT PRIMARY KEY,
                    email_address TEXT NOT NULL,
                    status TEXT NOT NULL,
                    provider TEXT NOT NULL
                );
            """
            )
            cursor.execute(
                """
                CREATE TABLE threads (
                    id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL,
                    gmail_thread_id TEXT NOT NULL,
                    subject_normalized TEXT,
                    last_message_at TEXT
                );
            """
            )
            cursor.execute(
                """
                CREATE TABLE emails (
                    id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL,
                    thread_id TEXT NOT NULL,
                    gmail_message_id TEXT NOT NULL,
                    internal_date TEXT NOT NULL,
                    from_address TEXT NOT NULL,
                    subject TEXT,
                    snippet TEXT,
                    body_text TEXT,
                    content_hash TEXT
                );
            """
            )
            cursor.execute(
                """
                CREATE TABLE action_items (
                    id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    due_at TEXT,
                    due_date_evidence TEXT,
                    status TEXT NOT NULL,
                    confidence REAL
                );
            """
            )

            total_records = 0

            # Query & Export accounts
            profile_id = profile_id or settings.local_profile_id
            acct_query = select(GmailAccount).where(
                GmailAccount.status != "deleted", GmailAccount.profile_id == profile_id
            )
            if account_id:
                acct_query = acct_query.where(GmailAccount.id == account_id)
            acct_res = await session.execute(acct_query)
            accounts = acct_res.scalars().all()

            for a in accounts:
                cursor.execute(
                    "INSERT INTO accounts VALUES (?, ?, ?, ?)",
                    (str(a.id), a.email_address, a.status, a.provider),
                )
                total_records += 1

            # Query & Export threads
            owned_account_ids = select(GmailAccount.id).where(GmailAccount.profile_id == profile_id)
            thread_query = select(EmailThread).where(EmailThread.gmail_account_id.in_(owned_account_ids))
            if account_id:
                thread_query = thread_query.where(EmailThread.gmail_account_id == account_id)
            thread_res = await session.execute(thread_query)
            threads = thread_res.scalars().all()
            for t in threads:
                cursor.execute(
                    "INSERT INTO threads VALUES (?, ?, ?, ?, ?)",
                    (
                        str(t.id),
                        str(t.gmail_account_id),
                        t.gmail_thread_id,
                        t.subject_normalized,
                        t.last_message_at.isoformat() if t.last_message_at else None,
                    ),
                )
                total_records += 1

            # Query & Export emails
            email_query = select(Email).where(Email.gmail_account_id.in_(owned_account_ids))
            if account_id:
                email_query = email_query.where(Email.gmail_account_id == account_id)
            email_res = await session.execute(email_query)
            emails = email_res.scalars().all()
            for e in emails:
                cursor.execute(
                    "INSERT INTO emails VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        str(e.id),
                        str(e.gmail_account_id),
                        str(e.thread_id),
                        e.gmail_message_id,
                        e.internal_date.isoformat() if e.internal_date else None,
                        e.from_address,
                        e.subject,
                        e.snippet,
                        e.body_text,
                        e.content_hash,
                    ),
                )
                total_records += 1

            # Query & Export tasks
            task_query = select(ActionItem).where(ActionItem.gmail_account_id.in_(owned_account_ids))
            if account_id:
                task_query = task_query.where(ActionItem.gmail_account_id == account_id)
            task_res = await session.execute(task_query)
            tasks = task_res.scalars().all()
            for tk in tasks:
                cursor.execute(
                    "INSERT INTO action_items VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (
                        str(tk.id),
                        str(tk.gmail_account_id),
                        tk.title,
                        tk.due_at.isoformat() if tk.due_at else None,
                        tk.due_date_evidence,
                        tk.status,
                        tk.confidence,
                    ),
                )
                total_records += 1

            # Write metadata
            now_iso = datetime.now(UTC).isoformat()
            cursor.execute("INSERT INTO metadata VALUES (?, ?)", ("export_version", "1.0.0"))
            cursor.execute("INSERT INTO metadata VALUES (?, ?)", ("created_at", now_iso))
            cursor.execute("INSERT INTO metadata VALUES (?, ?)", ("total_records", str(total_records)))

            conn.commit()
        finally:
            conn.close()

        file_size = output_path.stat().st_size
        sha256 = compute_file_sha256(output_path)
        backup_id = f"sqlite_{uuid.uuid4().hex[:12]}"

        # Write companion manifest JSON
        from backend.app.db.session import is_postgres

        loss_warning = "Portable export: does not include internal OAuth credentials or private encryption keys."
        if is_postgres():
            loss_warning += " Does not include raw pgvector embeddings."

        meta = BackupMetadata(
            backup_id=backup_id,
            backup_type="sqlite_export",
            created_at=now_iso,
            file_path=str(output_path),
            file_size_bytes=file_size,
            sha256_checksum=sha256,
            schema_version="1.0.0",
            total_records=total_records,
            data_loss_warning=loss_warning,
        )

        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(meta.__dict__, f, indent=2)

        return meta


class RestorePreflightService:
    """Validates backup compatibility, checksums, and reports risks before restoration."""

    @staticmethod
    def inspect_sqlite_backup(backup_file: Path) -> dict[str, Any]:
        """Preflight analysis of SQLite backup file."""
        if not backup_file.exists():
            raise NotFoundError(f"Backup file not found: {backup_file}")
        if not backup_file.is_file() or backup_file.stat().st_size > 1024 * 1024 * 1024:
            raise AppError(
                "INVALID_BACKUP_SIZE",
                "Backup must be a regular file no larger than 1 GiB.",
                status_code=400,
            )

        calculated_checksum = compute_file_sha256(backup_file)

        manifest_file = backup_file.with_suffix(".json")
        expected_checksum: str | None = None
        if manifest_file.exists():
            try:
                with open(manifest_file, encoding="utf-8") as f:
                    manifest_data = json.load(f)
                if not isinstance(manifest_data, dict):
                    raise ValueError("Manifest must contain a JSON object.")
                expected_checksum = manifest_data.get("sha256_checksum")
                if not isinstance(expected_checksum, str) or not re.fullmatch(r"[0-9a-f]{64}", expected_checksum):
                    raise ValueError("Manifest checksum is missing or malformed.")
            except (OSError, json.JSONDecodeError, ValueError) as exc:
                raise AppError(
                    "INVALID_BACKUP_MANIFEST",
                    "Backup manifest is unreadable or has no valid SHA-256 checksum.",
                    status_code=400,
                ) from exc

        if expected_checksum and expected_checksum != calculated_checksum:
            raise AppError(
                "CHECKSUM_MISMATCH",
                "Backup file checksum does not match manifest. File may be corrupted or tampered.",
                status_code=400,
            )

        conn = sqlite3.connect(str(backup_file))
        try:
            conn.execute("PRAGMA query_only=ON")
            cursor = conn.cursor()
            cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
            tables = [row[0] for row in cursor.fetchall()]

            integrity_result = cursor.execute("PRAGMA quick_check").fetchone()
            if not integrity_result or integrity_result[0] != "ok":
                raise ValueError("SQLite integrity check failed.")

            required_tables = {"accounts", "threads", "emails", "action_items", "metadata"}
            missing_tables = sorted(required_tables.difference(tables))
            if missing_tables:
                raise ValueError(f"Required backup tables are missing: {', '.join(missing_tables)}")

            export_version = cursor.execute("SELECT value FROM metadata WHERE key = ?", ("export_version",)).fetchone()
            if not export_version or export_version[0] != "1.0.0":
                raise ValueError("Unsupported or missing backup export version.")

            counts = {}
            for t in ["accounts", "threads", "emails", "action_items"]:
                if t in tables:
                    cursor.execute(f"SELECT COUNT(*) FROM {t}")
                    counts[t] = cursor.fetchone()[0]
        except Exception as e:
            raise AppError(
                "CORRUPT_BACKUP_FILE",
                "Backup failed SQLite integrity or schema validation.",
                status_code=400,
            ) from e
        finally:
            conn.close()

        return {
            "file_path": str(backup_file),
            "file_size_bytes": backup_file.stat().st_size,
            "sha256_checksum": calculated_checksum,
            "structurally_valid": True,
            "checksum_verified": expected_checksum is not None,
            "verified": expected_checksum is not None,
            "tables_found": tables,
            "record_counts": counts,
            "target_compatibility": "compatible",
            "overwrite_warning": (
                "Restoring will merge or replace corresponding local records. "
                "A fresh native PostgreSQL backup is recommended prior to restoring."
            ),
        }


class DataRetentionService:
    """Safely prunes data according to explicit retention policies (FR-DATA-005).

    Manual-only execution: No auto-pruning runs at startup.
    """

    @staticmethod
    async def prune_audit_logs(session: AsyncSession, older_than: datetime, profile_id: uuid.UUID | None = None) -> int:
        """Prune audit logs older than the retention threshold."""
        stmt = delete(AuditEvent).where(
            AuditEvent.created_at < older_than,
            AuditEvent.profile_id == (profile_id or settings.local_profile_id),
        )
        res = await session.execute(stmt)
        await session.commit()
        if isinstance(res, CursorResult):
            return int(res.rowcount or 0)
        return 0

    @staticmethod
    async def prune_assistant_conversations(
        session: AsyncSession, older_than: datetime, profile_id: uuid.UUID | None = None
    ) -> int:
        """Prune assistant conversations and messages older than the threshold."""
        stmt = delete(AssistantConversation).where(
            AssistantConversation.updated_at < older_than,
            AssistantConversation.profile_id == (profile_id or settings.local_profile_id),
        )
        res = await session.execute(stmt)
        await session.commit()
        if isinstance(res, CursorResult):
            return int(res.rowcount or 0)
        return 0

    @staticmethod
    async def delete_account_local_data(
        session: AsyncSession,
        account_id: uuid.UUID,
        profile_id: uuid.UUID | None = None,
    ) -> dict[str, int]:
        """Cascade-delete all emails, threads, embeddings, and tasks for an account."""
        owner_id = profile_id or settings.local_profile_id
        account_exists = await session.scalar(
            select(GmailAccount.id).where(
                GmailAccount.id == account_id,
                GmailAccount.profile_id == owner_id,
            )
        )
        if account_exists is None:
            raise NotFoundError("Account not found for the active local profile.")

        # Embeddings
        res_emb = await session.execute(delete(EmailEmbedding).where(EmailEmbedding.gmail_account_id == account_id))
        # Tasks
        res_tsk = await session.execute(delete(ActionItem).where(ActionItem.gmail_account_id == account_id))
        # Emails
        res_eml = await session.execute(delete(Email).where(Email.gmail_account_id == account_id))
        # Threads
        res_thd = await session.execute(delete(EmailThread).where(EmailThread.gmail_account_id == account_id))
        await session.commit()

        def _count(r: Any) -> int:
            return int(r.rowcount or 0) if isinstance(r, CursorResult) else 0

        return {
            "embeddings_deleted": _count(res_emb),
            "tasks_deleted": _count(res_tsk),
            "emails_deleted": _count(res_eml),
            "threads_deleted": _count(res_thd),
        }
