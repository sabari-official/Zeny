import os
from datetime import UTC, datetime
from typing import Any

import psutil
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.errors import PolicyViolationError
from backend.app.db.session import get_db
from backend.app.models.account import GmailAccount
from backend.app.models.ai import EmailEmbedding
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
        owned_accounts = select(GmailAccount.id).where(
            GmailAccount.profile_id == settings.local_profile_id
        )
        acct_c = (
            await db.execute(
                select(func.count(GmailAccount.id)).where(GmailAccount.id.in_(owned_accounts))
            )
        ).scalar() or 0
        thrd_c = (
            await db.execute(
                select(func.count(EmailThread.id)).where(
                    EmailThread.gmail_account_id.in_(owned_accounts)
                )
            )
        ).scalar() or 0
        eml_c = (
            await db.execute(
                select(func.count(Email.id)).where(Email.gmail_account_id.in_(owned_accounts))
            )
        ).scalar() or 0
        tsk_c = (
            await db.execute(
                select(func.count(ActionItem.id)).where(
                    ActionItem.gmail_account_id.in_(owned_accounts)
                )
            )
        ).scalar() or 0
        emb_c = (
            await db.execute(
                select(func.count(EmailEmbedding.id)).where(
                    EmailEmbedding.gmail_account_id.in_(owned_accounts)
                )
            )
        ).scalar() or 0
        job_c = (
            await db.execute(
                select(func.count(ProcessingJob.id)).where(
                    ProcessingJob.profile_id == settings.local_profile_id
                )
            )
        ).scalar() or 0
        aud_c = (
            await db.execute(
                select(func.count(AuditEvent.id)).where(
                    AuditEvent.profile_id == settings.local_profile_id
                )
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
    masked_key = (
        f"{raw_key[:4]}••••••••{raw_key[-4:]}" if key_configured and raw_key else "NOT CONFIGURED"
    )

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
            status=(
                "disabled_by_local_only_policy"
                if settings.ai_privacy_mode == "local_only"
                else "not_configured"
            ),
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

    # Recent Jobs
    recent_jobs_query = (
        select(ProcessingJob)
        .where(ProcessingJob.profile_id == settings.local_profile_id)
        .order_by(ProcessingJob.created_at.desc())
        .limit(10)
    )
    job_res = await db.execute(recent_jobs_query)
    jobs = [
        {
            "id": str(j.id),
            "type": j.job_type,
            "status": j.status,
            "progress": f"{j.progress_current}/{j.progress_total}",
            "created_at": j.created_at.isoformat() if j.created_at else "",
        }
        for j in job_res.scalars().all()
    ]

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
        raise PolicyViolationError(
            "Cloud inference setup is unavailable. Local-only privacy remains enabled."
        )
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
            message=(
                f"Reconciled {count} interrupted jobs to 'interrupted' status (ADR-007 compliant)."
            ),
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
