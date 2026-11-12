import hashlib
import hmac
import ipaddress
import re
import uuid
from urllib.parse import urlsplit

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from backend.app.core.config import settings
from backend.app.core.errors import ForbiddenError, UnauthorizedError, app_error_handler

EXEMPT_PATHS = {
    "/api/v1/health",
    "/docs",
    "/redoc",
    "/openapi.json",
}


class LoopbackSecurityMiddleware(BaseHTTPMiddleware):
    """
    Guards the local API:
    1. Enforces loopback client and safe Origin/Host.
    2. Validates per-launch session token for stateful / protected routes.
    3. Injects unique request correlation ID.
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        supplied_request_id = request.headers.get("x-request-id", "")
        request_id = (
            supplied_request_id
            if len(supplied_request_id) <= 128
            and re.fullmatch(r"[A-Za-z0-9._:-]+", supplied_request_id)
            else str(uuid.uuid4())
        )
        request.state.request_id = request_id

        # 1. Loopback client verification
        client_host = request.client.host if request.client else "unknown"
        try:
            is_loopback = ipaddress.ip_address(client_host).is_loopback
        except ValueError:
            is_loopback = client_host.lower() in {"localhost", "testclient"}
        if not is_loopback and settings.app_env != "test":
            return await app_error_handler(
                request,
                ForbiddenError(
                    f"Access rejected: client '{client_host}' is not a local loopback interface"
                ),
            )

        if settings.app_env != "test":
            host_header = request.headers.get("host", "").lower()
            allowed_hosts = {
                f"{settings.local_api_host}:{settings.local_api_port}".lower(),
                f"127.0.0.1:{settings.local_api_port}",
                f"localhost:{settings.local_api_port}",
                f"[::1]:{settings.local_api_port}",
            }
            if host_header not in allowed_hosts:
                return await app_error_handler(
                    request,
                    ForbiddenError(
                        "Access rejected: Host header is not an approved loopback authority"
                    ),
                )

        # 2. Origin header verification
        origin = request.headers.get("origin")
        if origin and not _is_allowed_origin(origin):
            return await app_error_handler(
                request,
                ForbiddenError("Access rejected: cross-origin request from unauthorized host"),
            )

        # 3. Check session token on protected API paths
        path = request.url.path
        if path.startswith("/api/") and path not in EXEMPT_PATHS:
            session_token = request.headers.get("x-session-token")
            if not session_token or not hmac.compare_digest(
                session_token, settings.local_api_session_secret
            ):
                return await app_error_handler(
                    request,
                    UnauthorizedError("Missing or invalid X-Session-Token header"),
                )

        response: Response = await call_next(request)
        if path == "/api/v1/health":
            challenge = request.headers.get("x-startup-challenge", "")
            if re.fullmatch(r"[0-9a-f]{64}", challenge):
                proof = hmac.new(
                    settings.local_api_session_secret.encode("utf-8"),
                    challenge.encode("ascii"),
                    hashlib.sha256,
                ).hexdigest()
                response.headers["X-Startup-Proof"] = proof
        response.headers["X-Request-ID"] = request_id
        return response


def _is_allowed_origin(origin: str) -> bool:
    """Compare parsed origin components; never accept lookalike host prefixes."""
    try:
        parsed = urlsplit(origin)
        if (
            parsed.username
            or parsed.password
            or parsed.path not in ("", "/")
            or parsed.query
            or parsed.fragment
        ):
            return False
        host = (parsed.hostname or "").lower()
        port = parsed.port
    except ValueError:
        return False

    allowed = {
        ("http", "127.0.0.1", settings.local_api_port),
        ("http", "localhost", settings.local_api_port),
        ("https", "tauri.localhost", None),
        ("tauri", "localhost", None),
    }
    return (parsed.scheme.lower(), host, port) in allowed
