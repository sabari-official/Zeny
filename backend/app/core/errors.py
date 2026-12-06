import uuid
from typing import Any

from fastapi import Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.exc import SQLAlchemyError
from starlette.exceptions import HTTPException as StarletteHTTPException

from backend.app.core.config import settings
from backend.app.observability.logging import get_logger


class ErrorPayload(BaseModel):
    code: str
    message: str
    request_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    details: list[Any] = Field(default_factory=list)


class ApiErrorResponse(BaseModel):
    error: ErrorPayload


class AppError(Exception):
    """Base application exception with safe error code and status."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: list[Any] | None = None,
    ):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or []


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Authentication required or invalid session token"):
        super().__init__(
            code="UNAUTHORIZED",
            message=message,
            status_code=status.HTTP_401_UNAUTHORIZED,
        )


class ForbiddenError(AppError):
    def __init__(self, message: str = "Access forbidden to requested resource"):
        super().__init__(
            code="FORBIDDEN",
            message=message,
            status_code=status.HTTP_403_FORBIDDEN,
        )


class NotFoundError(AppError):
    def __init__(self, message: str = "Requested resource not found"):
        super().__init__(
            code="NOT_FOUND",
            message=message,
            status_code=status.HTTP_404_NOT_FOUND,
        )


class PolicyViolationError(AppError):
    def __init__(self, message: str):
        super().__init__(
            code="POLICY_VIOLATION",
            message=message,
            status_code=status.HTTP_400_BAD_REQUEST,
        )


def get_request_id(request: Request) -> str:
    """Retrieve or generate a correlation request ID."""
    return getattr(request.state, "request_id", str(uuid.uuid4()))


async def app_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """Handles controlled domain application errors."""
    if isinstance(exc, AppError):
        code = exc.code
        message = exc.message
        status_code = exc.status_code
        details = exc.details
    else:
        code = "APPLICATION_ERROR"
        message = str(exc)
        status_code = status.HTTP_400_BAD_REQUEST
        details = []

    payload = ApiErrorResponse(
        error=ErrorPayload(
            code=code,
            message=message,
            request_id=get_request_id(request),
            details=details,
        )
    )
    return JSONResponse(status_code=status_code, content=payload.model_dump())


async def http_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Handles standard HTTP exceptions such as 404 Not Found."""
    status_code = exc.status_code if isinstance(exc, StarletteHTTPException) else 500
    detail = exc.detail if isinstance(exc, StarletteHTTPException) else "Internal server error"

    code_map = {
        status.HTTP_401_UNAUTHORIZED: "UNAUTHORIZED",
        status.HTTP_403_FORBIDDEN: "FORBIDDEN",
        status.HTTP_404_NOT_FOUND: "NOT_FOUND",
        status.HTTP_405_METHOD_NOT_ALLOWED: "METHOD_NOT_ALLOWED",
    }
    code = code_map.get(status_code, "HTTP_ERROR")
    payload = ApiErrorResponse(
        error=ErrorPayload(
            code=code,
            message=str(detail),
            request_id=get_request_id(request),
            details=[],
        )
    )
    return JSONResponse(status_code=status_code, content=payload.model_dump())


async def validation_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """Handles FastAPI/Pydantic request validation errors without exposing internal traces."""
    safe_details = []
    if isinstance(exc, RequestValidationError):
        for err in exc.errors():
            loc = ".".join(str(p) for p in err.get("loc", []))
            safe_details.append({"field": loc, "issue": err.get("msg", "Invalid value")})

    payload = ApiErrorResponse(
        error=ErrorPayload(
            code="INVALID_ARGUMENT",
            message="Request parameters failed validation",
            request_id=get_request_id(request),
            details=safe_details,
        )
    )
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content=payload.model_dump(),
    )


logger = get_logger("core.errors")


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Handles unexpected 500 exceptions, strictly redacting stack traces and internal secrets."""
    logger.error("unhandled_server_exception", error_type=type(exc).__name__, path=request.url.path)
    if isinstance(exc, SQLAlchemyError):
        error_code = "SAVED_MAIL_UNAVAILABLE"
        message = "Zeny couldn’t reach the place where your saved mail is kept. Check your connection and try again."
        status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    else:
        error_code = "INTERNAL_ERROR"
        message = (
            f"An unexpected internal server error occurred: {exc}"
            if settings.app_env != "production"
            else "Zeny couldn’t complete that request. Try again in a moment."
        )
        status_code = status.HTTP_500_INTERNAL_SERVER_ERROR
    payload = ApiErrorResponse(
        error=ErrorPayload(
            code=error_code,
            message=message,
            request_id=get_request_id(request),
            details=[],
        )
    )
    return JSONResponse(
        status_code=status_code,
        content=payload.model_dump(),
    )
