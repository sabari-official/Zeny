import asyncio
import sys
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import Response

from backend.app.api.v1 import (
    accounts,
    assistant,
    backups,
    brain,
    compose,
    emails,
    health,
    models,
    system,
    tasks,
)
from backend.app.core.config import settings
from backend.app.core.errors import (
    AppError,
    app_error_handler,
    http_exception_handler,
    unhandled_exception_handler,
    validation_error_handler,
)
from backend.app.core.security import LoopbackSecurityMiddleware
from backend.app.observability.logging import get_logger, setup_logging

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """
    Startup & shutdown lifecycle.
    Non-negotiable rule: Startup must never create or resume processing jobs.
    """
    setup_logging(log_level=settings.app_log_level)
    logger = get_logger("app.lifecycle")
    app.state.database_ready = False
    try:
        from backend.app.db.session import init_db

        await init_db()
        logger.info("database_initialized")
    except Exception as exc:
        logger.error("database_init_failed", error=str(exc))
        raise RuntimeError("The database could not be initialized; the API will not start.") from exc
    app.state.database_ready = True

    if settings.app_env != "test":
        try:
            from backend.app.db.session import async_session_factory
            from backend.app.services.audit.audit_service import record_audit_event

            async with async_session_factory() as startup_db:
                await record_audit_event(
                    startup_db,
                    action="system.startup",
                    target_type="system",
                    target_id="daemon",
                    result="active",
                    actor="system",
                    safe_metadata={"env": settings.app_env, "version": "0.1.0"},
                )
        except Exception as exc:
            logger.warning("startup_audit_event_failed", error_type=type(exc).__name__)
    logger.info(
        "api_starting",
        host=settings.local_api_host,
        port=settings.local_api_port,
        ai_privacy_mode=settings.ai_privacy_mode,
        env=settings.app_env,
    )
    try:
        from backend.app.services.ai.enrichment_worker import (
            start_enrichment_worker,
            stop_enrichment_worker,
        )

        if settings.app_env != "test":
            await start_enrichment_worker()
    except Exception as exc:
        logger.warning("ai_enrichment_worker_start_failed", error=str(exc))

    yield

    try:
        if settings.app_env != "test":
            await stop_enrichment_worker()
    except Exception:
        pass
    logger.info("api_stopped")


def create_app() -> FastAPI:
    """Builds and configures the FastAPI application."""
    app = FastAPI(
        title="Gmail AI Agent Local API",
        version="0.1.0",
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url="/redoc" if settings.app_env != "production" else None,
        lifespan=lifespan,
    )

    # 1. Register security middleware
    app.add_middleware(LoopbackSecurityMiddleware)

    # 2. Register exception handlers (conforming to schemas/error.schema.json)
    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)

    # 3. Include API v1 routers
    app.include_router(health.router, prefix="/api/v1")
    app.include_router(system.router, prefix="/api/v1")
    app.include_router(accounts.router, prefix="/api/v1")
    app.include_router(emails.router, prefix="/api/v1")
    app.include_router(models.router, prefix="/api/v1")
    app.include_router(assistant.router, prefix="/api/v1")
    app.include_router(tasks.router, prefix="/api/v1")
    app.include_router(backups.router, prefix="/api/v1")
    app.include_router(compose.router, prefix="/api/v1")
    app.include_router(brain.router, prefix="/api/v1")

    # 4. Direct SPA & Static Assets Serving (Single-process desktop workstation)
    dist_dir = Path(__file__).resolve().parent.parent.parent / "apps" / "desktop" / "dist"
    index_file = dist_dir / "index.html"
    assets_dir = dist_dir / "assets"

    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="static_assets")

    def render_index() -> HTMLResponse:
        page = index_file.read_text(encoding="utf-8")
        response = HTMLResponse(page)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Pragma"] = "no-cache"
        return response

    if index_file.exists():

        @app.get("/", include_in_schema=False)
        async def serve_root() -> HTMLResponse:
            return render_index()

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa_fallback(full_path: str) -> Response:
            if full_path.startswith("api/"):
                raise StarletteHTTPException(status_code=404, detail="API route not found")
            resolved_dist = dist_dir.resolve()
            try:
                candidate_path = (dist_dir / full_path).resolve()
            except Exception:
                return render_index()
            if candidate_path.is_relative_to(resolved_dist) and candidate_path.is_file():
                return FileResponse(candidate_path)
            return render_index()

    return app


app = create_app()
