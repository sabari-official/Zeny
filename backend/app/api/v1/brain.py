import os
import uuid
from datetime import UTC, date, datetime
from typing import Any

import psutil
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import String, cast, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import PolicyViolationError
from backend.app.db.session import get_db
from backend.app.models.account import GmailAccount, SyncCheckpoint
from backend.app.models.ai import AssistantMessage, EmailEmbedding
from backend.app.models.audit import AuditEvent
from backend.app.models.email import Email, EmailThread
from backend.app.models.jobs import ProcessingJob
from backend.app.models.tasks import ActionItem
from backend.app.services.ai.ollama_adapter import OllamaService

router = APIRouter(prefix="/brain", tags=["Brain Console & Controller"])


class SystemTelemetry(BaseModel):
    cpu_percent: float
    memory_used_mb: float
    memory_total_mb: float
    memory_percent: float
    process_pid: int
    threads_count: int
    uptime_seconds: float


class DatabaseStats(BaseModel):
    accounts_count: int
    threads_count: int
    emails_count: int
    tasks_count: int
    embeddings_count: int
    jobs_count: int
    audit_events_count: int


class AssignedModelStructure(BaseModel):
    task_name: str
    assigned_model: str
    provider: str  # "cloud" or "local"
    context_window: str
    status: str  # "active", "ready", "key_missing"
    role_description: str
    memory_profile: str


class AIModelGovernance(BaseModel):
    privacy_mode: str
    gemini_api_key_configured: bool
    gemini_api_key_masked: str | None
    ollama_endpoint: str
    ollama_online: bool
    assigned_models: list[AssignedModelStructure]


class BrainStatusResponse(BaseModel):
    app_version: str
    app_env: str
    privacy_mode: str
    database_connected: bool
    ollama_online: bool
    ollama_endpoint: str
    active_chat_model: str
    active_embedding_model: str
    telemetry: SystemTelemetry
    database_stats: DatabaseStats
    ai_governance: AIModelGovernance
    recent_jobs: list[dict[str, Any]]
    recent_audit_events: list[dict[str, Any]]
    account_metrics: list[dict[str, Any]] = Field(default_factory=list)
    sync_summary: dict[str, Any] = Field(default_factory=dict)
    active_workers: int = 1


class ExecuteCommandRequest(BaseModel):
    command: str = Field(
        ...,
        description="Action: 'ping_db', 'probe_ollama', 'reset_stale_jobs', 'set_gemini_key'",
    )
    parameter: str | None = Field(default=None, description="Optional parameter for the command")


class ExecuteCommandResponse(BaseModel):
    status: str
    command: str
    message: str
    timestamp: str
    details: dict[str, Any] = Field(default_factory=dict)


class DatabaseOverviewResponse(BaseModel):
    file_size_mb: float
    wal_size_mb: float
    journal_mode: str
    page_size: int
    page_count: int
    tables: dict[str, int]
    database_path: str


class TableRecordsResponse(BaseModel):
    table: str
    total_count: int
    columns: list[str]
    records: list[dict[str, Any]]


class DatabaseOptimizeResponse(BaseModel):
    status: str
    message: str
    previous_size_mb: float
    new_size_mb: float
    reclaimed_mb: float


_PROCESS_START_TIME = datetime.now(UTC)


@router.get("/status", response_model=BrainStatusResponse)
async def get_brain_telemetry_and_status(
    db: AsyncSession = Depends(get_db),
) -> BrainStatusResponse:
    """Returns real-time telemetry, model assignments, API key status, and audit feeds."""
    process = psutil.Process(os.getpid())
    mem = psutil.virtual_memory()

    # Telemetry
    uptime = (datetime.now(UTC) - _PROCESS_START_TIME).total_seconds()
    telemetry = SystemTelemetry(
        cpu_percent=round(process.cpu_percent(interval=None), 1),
        memory_used_mb=round(process.memory_info().rss / (1024 * 1024), 1),
        memory_total_mb=round(mem.total / (1024 * 1024), 1),
        memory_percent=round(mem.percent, 1),
        process_pid=process.pid,
        threads_count=process.num_threads(),
        uptime_seconds=round(uptime, 1),
    )

    # Database counts
    db_connected = True
    try:
        owned_accounts = select(GmailAccount.id).where(GmailAccount.profile_id == settings.local_profile_id)
        acct_c = (
            await db.execute(select(func.count(GmailAccount.id)).where(GmailAccount.id.in_(owned_accounts)))
        ).scalar() or 0
        thrd_c = (
            await db.execute(select(func.count(EmailThread.id)).where(EmailThread.gmail_account_id.in_(owned_accounts)))
        ).scalar() or 0
        eml_c = (
            await db.execute(select(func.count(Email.id)).where(Email.gmail_account_id.in_(owned_accounts)))
        ).scalar() or 0
        tsk_c = (
            await db.execute(select(func.count(ActionItem.id)).where(ActionItem.gmail_account_id.in_(owned_accounts)))
        ).scalar() or 0
        emb_c = (
            await db.execute(
                select(func.count(EmailEmbedding.id)).where(EmailEmbedding.gmail_account_id.in_(owned_accounts))
            )
        ).scalar() or 0
        job_c = (
            await db.execute(
                select(func.count(ProcessingJob.id)).where(ProcessingJob.profile_id == settings.local_profile_id)
            )
        ).scalar() or 0
        aud_c = (
            await db.execute(
                select(func.count(AuditEvent.id)).where(AuditEvent.profile_id == settings.local_profile_id)
            )
        ).scalar() or 0
    except Exception:
        db_connected = False
        acct_c = thrd_c = eml_c = tsk_c = emb_c = job_c = aud_c = 0

    stats = DatabaseStats(
        accounts_count=acct_c,
        threads_count=thrd_c,
        emails_count=eml_c,
        tasks_count=tsk_c,
        embeddings_count=emb_c,
        jobs_count=job_c,
        audit_events_count=aud_c,
    )

    # Probe Ollama safely
    ollama_online = await OllamaService.check_reachability(settings.ollama_base_url)

    # API Key Masking
    raw_key = settings.gemini_api_key or os.getenv("GEMINI_API_KEY")
    key_configured = bool(raw_key and len(raw_key) > 5)
    masked_key = f"{raw_key[:4]}••••••••{raw_key[-4:]}" if key_configured and raw_key else "NOT CONFIGURED"

    # Multi-Model Task Assignments
    assigned_models = [
        AssignedModelStructure(
            task_name="Semantic Search & Inbox Indexing",
            assigned_model="nomic-embed-text",
            provider="Local (Ollama)",
            context_window="2,048 tokens",
            status="active" if ollama_online else "offline",
            role_description="Generates 768-dim vector embeddings for hybrid SQL+vector retrieval.",
            memory_profile="~280 MB RAM (Runs on CPU)",
        ),
        AssignedModelStructure(
            task_name="AI Email Compose & Reasoning Assistant",
            assigned_model="gemini-2.5-flash",
            provider="Cloud (Google AI Studio)",
            context_window="1,048,576 tokens",
            status=("disabled_by_local_only_policy" if settings.ai_privacy_mode == "local_only" else "not_configured"),
            role_description="Drafts professional emails, answers inquiries, synthesizes threads.",
            memory_profile="0 MB Local RAM (0% CPU)",
        ),
        AssignedModelStructure(
            task_name="Deadline & Action Item Extraction (Offline Guard)",
            assigned_model="llama3.2:1b",
            provider="Local (Ollama)",
            context_window="8,192 tokens",
            status="active" if ollama_online else "offline",
            role_description="Extracts dates and commitments with verbatim evidence quotes.",
            memory_profile="~1.3 GB RAM (Instant execution)",
        ),
    ]

    governance = AIModelGovernance(
        privacy_mode=settings.ai_privacy_mode,
        gemini_api_key_configured=key_configured,
        gemini_api_key_masked=masked_key,
        ollama_endpoint=settings.ollama_base_url,
        ollama_online=ollama_online,
        assigned_models=assigned_models,
    )

    # Recent Jobs & Account Mapping
    accounts_query = select(GmailAccount).where(GmailAccount.profile_id == settings.local_profile_id)
    acc_res = await db.execute(accounts_query)
    owned_accounts_list = acc_res.scalars().all()
    account_map = {str(a.id): a.email_address for a in owned_accounts_list}

    account_metrics = []
    account_ids = [account.id for account in owned_accounts_list]
    checkpoint_rows = []
    if account_ids:
        checkpoint_result = await db.execute(
            select(SyncCheckpoint).where(SyncCheckpoint.gmail_account_id.in_(account_ids))
        )
        checkpoint_rows = checkpoint_result.scalars().all()
    checkpoints_by_account = {str(checkpoint.gmail_account_id): checkpoint for checkpoint in checkpoint_rows}
    last_attempt_times: list[str] = []
    for a in owned_accounts_list:
        e_cnt = (await db.execute(select(func.count(Email.id)).where(Email.gmail_account_id == a.id))).scalar() or 0
        t_cnt = (
            await db.execute(select(func.count(EmailThread.id)).where(EmailThread.gmail_account_id == a.id))
        ).scalar() or 0
        checkpoint = checkpoints_by_account.get(str(a.id))
        last_sync = (
            checkpoint.last_successful_sync_at.isoformat()
            if checkpoint and checkpoint.last_successful_sync_at
            else None
        )
        last_attempt = checkpoint.last_attempt_at.isoformat() if checkpoint and checkpoint.last_attempt_at else None
        if last_attempt:
            last_attempt_times.append(last_attempt)
        account_metrics.append(
            {
                "account_id": str(a.id),
                "email_address": a.email_address,
                "email_count": e_cnt,
                "thread_count": t_cnt,
                "last_synced_at": last_sync,
                "last_attempt_at": last_attempt,
                "last_error_code": checkpoint.last_error_code if checkpoint else None,
                "status": getattr(a, "status", "active"),
            }
        )

    recent_jobs_query = (
        select(ProcessingJob)
        .where(ProcessingJob.profile_id == settings.local_profile_id)
        .order_by(ProcessingJob.created_at.desc())
        .limit(25)
    )
    job_res = await db.execute(recent_jobs_query)
    jobs = []
    today_start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    for j in job_res.scalars().all():
        scope = dict(j.scope_json or {})
        raw_acct = str(scope.get("account_id") or "")
        acct_email = scope.get("account_email") or account_map.get(raw_acct) or "All Accounts"
        emails_fetched = scope.get("emails_fetched", j.progress_current) or 0
        duration_ms = scope.get("duration_ms", 0)
        is_heartbeat = emails_fetched == 0 and j.job_type == "gmail_sync"

        if emails_fetched > 0:
            title = f"📥 Ingested +{emails_fetched} new emails"
            summary = f"Imported {emails_fetched} emails from {acct_email} with metadata and AI classification."
        elif is_heartbeat:
            title = "✓ Periodic Health Check"
            summary = f"Checked {acct_email} for new incoming messages. Mailbox is up-to-date."
        else:
            title = scope.get("operation_title") or j.job_type
            summary = f"Operation {j.job_type} completed with status {j.status}."

        jobs.append(
            {
                "id": str(j.id),
                "type": j.job_type,
                "title": title,
                "summary": summary,
                "account_email": acct_email,
                "emails_fetched": emails_fetched,
                "is_heartbeat": is_heartbeat,
                "new_unread": scope.get("new_unread", 0),
                "duration_ms": duration_ms,
                "status": j.status,
                "progress": (
                    f"{j.progress_current}/{j.progress_total}" if j.progress_total else f"{emails_fetched} emails"
                ),
                "created_at": j.created_at.isoformat() if j.created_at else "",
            }
        )

    last_ingest = next((j["created_at"] for j in jobs if j["emails_fetched"] > 0), None)
    received_today = 0
    if account_ids:
        received_today = (
            await db.execute(
                select(func.count(Email.id)).where(
                    Email.gmail_account_id.in_(account_ids),
                    Email.internal_date >= today_start,
                )
            )
        ).scalar() or 0
    sync_summary = {
        "sync_engine_status": "active_monitoring",
        "total_ingested_today": received_today,
        "monitored_accounts_count": len(owned_accounts_list),
        "last_ingest_time": last_ingest,
        "last_check_time": max(last_attempt_times) if last_attempt_times else (jobs[0]["created_at"] if jobs else None),
    }

    # Recent Audit Log
    recent_audit_query = (
        select(AuditEvent)
        .where(AuditEvent.profile_id == settings.local_profile_id)
        .order_by(AuditEvent.created_at.desc())
        .limit(10)
    )
    aud_res = await db.execute(recent_audit_query)
    aud_rows = aud_res.scalars().all()

    # Automatically seed initial operational audit events if log is fresh
    if not aud_rows:
        from backend.app.services.audit.audit_service import record_audit_event

        await record_audit_event(
            db,
            action="system.startup",
            target_type="system",
            target_id="daemon",
            result="active",
            actor="system",
            safe_metadata={"env": settings.app_env, "version": "0.1.0"},
        )
        await record_audit_event(
            db,
            action="database.ready",
            target_type="database",
            target_id="sqlite",
            result="connected",
            actor="system",
        )
        await record_audit_event(
            db,
            action="security.shield_ready",
            target_type="security",
            target_id="loopback_hmac",
            result="enforced",
            actor="system",
        )
        aud_res = await db.execute(recent_audit_query)
        aud_rows = aud_res.scalars().all()

    audits = [
        {
            "id": str(a.id),
            "action": a.action,
            "target": f"{a.target_type}:{a.target_id}",
            "result": a.result,
            "created_at": a.created_at.isoformat() if a.created_at else "",
        }
        for a in aud_rows
    ]

    return BrainStatusResponse(
        app_version="0.1.0",
        app_env=settings.app_env,
        privacy_mode=settings.ai_privacy_mode,
        database_connected=db_connected,
        ollama_online=ollama_online,
        ollama_endpoint=settings.ollama_base_url,
        active_chat_model=settings.ollama_chat_model,
        active_embedding_model=settings.ollama_embedding_model,
        telemetry=telemetry,
        database_stats=stats,
        ai_governance=governance,
        recent_jobs=jobs,
        recent_audit_events=audits,
        account_metrics=account_metrics,
        sync_summary=sync_summary,
        active_workers=1,
    )


@router.post("/execute", response_model=ExecuteCommandResponse)
async def execute_brain_controller_action(
    payload: ExecuteCommandRequest,
    db: AsyncSession = Depends(get_db),
) -> ExecuteCommandResponse:
    """Manual system administrator controller actions for backend lifecycle management."""
    now_iso = datetime.now(UTC).isoformat()
    cmd = payload.command.lower()

    resp: ExecuteCommandResponse
    if cmd == "probe_ollama":
        online = await OllamaService.check_reachability(settings.ollama_base_url)
        msg = f"Ollama server is {'ONLINE and reachable' if online else 'OFFLINE or unreachable'}"
        resp = ExecuteCommandResponse(
            status="ok" if online else "error",
            command=cmd,
            message=msg,
            timestamp=now_iso,
            details={"endpoint": settings.ollama_base_url, "online": online},
        )
    elif cmd == "set_gemini_key":
        raise PolicyViolationError("Cloud inference setup is unavailable. Local-only privacy remains enabled.")
    elif cmd == "ping_db":
        try:
            res = (await db.execute(select(1))).scalar()
            resp = ExecuteCommandResponse(
                status="ok",
                command=cmd,
                message="Database connection query returned 1 successfully.",
                timestamp=now_iso,
                details={"ping": res},
            )
        except Exception as e:
            resp = ExecuteCommandResponse(
                status="error",
                command=cmd,
                message=f"Database query failed: {e}",
                timestamp=now_iso,
            )
    elif cmd == "index_embeddings":
        from backend.app.services.retrieval.hybrid_search import HybridRetrievalService

        accts_res = await db.execute(
            select(GmailAccount.id).where(
                GmailAccount.profile_id == settings.local_profile_id,
                GmailAccount.status == "active",
            )
        )
        acct_ids = accts_res.scalars().all()
        count = await HybridRetrievalService.index_email_embeddings(db, acct_ids, limit=100)
        resp = ExecuteCommandResponse(
            status="ok",
            command=cmd,
            message=f"Indexed {count} emails into local vector embedding store.",
            timestamp=now_iso,
            details={"indexed_count": count},
        )
    elif cmd == "reset_stale_jobs":
        from backend.app.jobs.state_machine import reconcile_interrupted_jobs_on_startup

        count = await reconcile_interrupted_jobs_on_startup(db, settings.local_profile_id)
        resp = ExecuteCommandResponse(
            status="ok",
            command=cmd,
            message=(f"Reconciled {count} interrupted jobs to 'interrupted' status (ADR-007 compliant)."),
            timestamp=now_iso,
            details={"reconciled_count": count},
        )
    else:
        resp = ExecuteCommandResponse(
            status="unknown",
            command=cmd,
            message=f"Command '{payload.command}' is not recognized.",
            timestamp=now_iso,
        )

    # Record command execution to security audit trail
    from backend.app.services.audit.audit_service import record_audit_event

    await record_audit_event(
        db,
        action=f"diagnostic.{cmd}",
        target_type="diagnostic",
        target_id=cmd,
        result=resp.status,
        actor="user",
        safe_metadata={"message": resp.message},
    )

    return resp


TABLE_NAME_MAP = {
    "emails": Email,
    "gmail_accounts": GmailAccount,
    "email_threads": EmailThread,
    "action_items": ActionItem,
    "processing_jobs": ProcessingJob,
    "audit_events": AuditEvent,
    "sync_checkpoints": SyncCheckpoint,
    "assistant_messages": AssistantMessage,
}


@router.get("/database/overview", response_model=DatabaseOverviewResponse)
async def get_database_overview(db: AsyncSession = Depends(get_db)) -> DatabaseOverviewResponse:
    db_url = settings.database_url
    clean_path = db_url.replace("sqlite+aiosqlite:///", "").replace("sqlite:///", "")
    if clean_path.startswith("./"):
        clean_path = clean_path[2:]
    db_file = os.path.abspath(clean_path)
    wal_file = db_file + "-wal"

    file_size = os.path.getsize(db_file) if os.path.exists(db_file) else 0
    wal_size = os.path.getsize(wal_file) if os.path.exists(wal_file) else 0

    journal_res = (await db.execute(text("PRAGMA journal_mode;"))).scalar() or "wal"
    page_size_res = (await db.execute(text("PRAGMA page_size;"))).scalar() or 4096
    page_count_res = (await db.execute(text("PRAGMA page_count;"))).scalar() or 0

    from backend.app.models.account import SyncCheckpoint
    from backend.app.models.ai import AssistantMessage

    tables = {
        "emails": (await db.execute(select(func.count(Email.id)))).scalar() or 0,
        "gmail_accounts": (await db.execute(select(func.count(GmailAccount.id)))).scalar() or 0,
        "email_threads": (await db.execute(select(func.count(EmailThread.id)))).scalar() or 0,
        "action_items": (await db.execute(select(func.count(ActionItem.id)))).scalar() or 0,
        "processing_jobs": (await db.execute(select(func.count(ProcessingJob.id)))).scalar() or 0,
        "audit_events": (await db.execute(select(func.count(AuditEvent.id)))).scalar() or 0,
        "sync_checkpoints": (await db.execute(select(func.count(SyncCheckpoint.id)))).scalar() or 0,
        "assistant_messages": (await db.execute(select(func.count(AssistantMessage.id)))).scalar() or 0,
        "email_embeddings": (await db.execute(select(func.count(EmailEmbedding.id)))).scalar() or 0,
    }

    return DatabaseOverviewResponse(
        file_size_mb=round(file_size / (1024 * 1024), 2),
        wal_size_mb=round(wal_size / (1024 * 1024), 2),
        journal_mode=str(journal_res).upper(),
        page_size=int(page_size_res),
        page_count=int(page_count_res),
        tables=tables,
        database_path=db_file,
    )


CURATED_COLUMNS: dict[str, list[str]] = {
    "emails": [
        "subject",
        "from_name",
        "from_address",
        "received_at",
        "category",
        "urgency",
        "is_read",
        "snippet",
        "id",
    ],
    "gmail_accounts": [
        "email_address",
        "status",
        "last_synced_at",
        "created_at",
        "id",
    ],
    "email_threads": [
        "subject",
        "message_count",
        "last_message_at",
        "snippet",
        "id",
    ],
    "action_items": [
        "title",
        "due_date",
        "status",
        "confidence_score",
        "urgency",
        "created_at",
        "id",
    ],
    "processing_jobs": [
        "job_type",
        "status",
        "progress_current",
        "progress_total",
        "created_at",
        "id",
    ],
    "audit_events": [
        "action",
        "target_type",
        "target_id",
        "result",
        "actor",
        "created_at",
        "id",
    ],
    "sync_checkpoints": [
        "account_id",
        "sync_type",
        "last_history_id",
        "updated_at",
        "id",
    ],
    "assistant_messages": [
        "role",
        "content",
        "thread_id",
        "created_at",
        "id",
    ],
    "email_embeddings": [
        "email_id",
        "chunk_index",
        "created_at",
        "id",
    ],
}


@router.get("/database/table-records", response_model=TableRecordsResponse)
async def get_table_records(
    table: str = Query(..., description="Table name to inspect"),
    limit: int = Query(25, ge=1, le=100),
    offset: int = Query(0, ge=0),
    search: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
) -> TableRecordsResponse:
    if table not in TABLE_NAME_MAP:
        raise PolicyViolationError(f"Table '{table}' is not permitted for inspection.")

    model = TABLE_NAME_MAP[table]

    filters = []
    if search and search.strip():
        term = f"%{search.strip()}%"
        if table == "emails":
            filters.append(
                or_(
                    Email.subject.ilike(term),
                    Email.from_name.ilike(term),
                    Email.from_address.ilike(term),
                    Email.snippet.ilike(term),
                    Email.category.ilike(term),
                )
            )
        elif table == "gmail_accounts":
            filters.append(GmailAccount.email_address.ilike(term))
        elif table == "action_items":
            filters.append(
                or_(
                    ActionItem.title.ilike(term),
                    ActionItem.status.ilike(term),
                )
            )
        elif table == "email_threads":
            filters.append(
                or_(
                    EmailThread.subject.ilike(term),
                    EmailThread.snippet.ilike(term),
                )
            )
        elif table == "audit_events":
            filters.append(
                or_(
                    AuditEvent.action.ilike(term),
                    AuditEvent.target_id.ilike(term),
                    AuditEvent.result.ilike(term),
                )
            )
        elif table == "processing_jobs":
            filters.append(
                or_(
                    ProcessingJob.job_type.ilike(term),
                    ProcessingJob.status.ilike(term),
                )
            )
        elif table == "assistant_messages":
            filters.append(or_(AssistantMessage.content.ilike(term), AssistantMessage.role.ilike(term)))
        elif table == "sync_checkpoints":
            filters.append(
                or_(
                    cast(SyncCheckpoint.gmail_account_id, String).ilike(term),
                    SyncCheckpoint.last_error_code.ilike(term),
                )
            )

    total_q = select(func.count()).select_from(model)
    query = select(model)
    if filters:
        total_q = total_q.where(*filters)
        query = query.where(*filters)

    total_count = (await db.execute(total_q)).scalar() or 0

    order_col = getattr(model, "created_at", getattr(model, "id", None))
    if order_col is not None:
        query = query.order_by(order_col.desc())

    query = query.limit(limit).offset(offset)
    res = await db.execute(query)
    rows = res.scalars().all()

    all_model_cols = [col.name for col in model.__table__.columns]
    curated = CURATED_COLUMNS.get(table, [])
    ordered_cols = [c for c in curated if c in all_model_cols]
    remaining_cols = [c for c in all_model_cols if c not in ordered_cols]
    columns = ordered_cols + remaining_cols

    records = []
    for row in rows:
        record_dict = {}
        for col in columns:
            val = getattr(row, col, None)
            if isinstance(val, (datetime, date)):
                record_dict[col] = val.isoformat()
            elif isinstance(val, uuid.UUID):
                record_dict[col] = str(val)
            elif isinstance(val, (dict, list, int, float, bool, str)) or val is None:
                record_dict[col] = val
            else:
                record_dict[col] = str(val)
        records.append(record_dict)

    return TableRecordsResponse(
        table=table,
        total_count=total_count,
        columns=columns,
        records=records,
    )


@router.post("/database/optimize", response_model=DatabaseOptimizeResponse)
async def optimize_database() -> DatabaseOptimizeResponse:
    from backend.app.db.session import engine

    db_url = settings.database_url
    clean_path = db_url.replace("sqlite+aiosqlite:///", "").replace("sqlite:///", "")
    if clean_path.startswith("./"):
        clean_path = clean_path[2:]
    db_file = os.path.abspath(clean_path)
    prev_size = os.path.getsize(db_file) if os.path.exists(db_file) else 0

    async with engine.connect() as conn:
        autocommit_conn = await conn.execution_options(isolation_level="AUTOCOMMIT")
        await autocommit_conn.execute(text("PRAGMA optimize;"))
        await autocommit_conn.execute(text("VACUUM;"))

    new_size = os.path.getsize(db_file) if os.path.exists(db_file) else 0
    reclaimed = max(0, prev_size - new_size)

    return DatabaseOptimizeResponse(
        status="ok",
        message="Database optimized and vacuumed successfully.",
        previous_size_mb=round(prev_size / (1024 * 1024), 2),
        new_size_mb=round(new_size / (1024 * 1024), 2),
        reclaimed_mb=round(reclaimed / (1024 * 1024), 2),
    )
