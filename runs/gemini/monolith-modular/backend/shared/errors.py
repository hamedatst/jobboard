"""Shared application error primitives and FastAPI exception handlers."""

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError, OperationalError

from shared.database import dispose_active_engine


class AppError(Exception):
    """Base error mapped to a safe, structured HTTP response."""

    def __init__(self, message: str, status_code: int, code: str) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class UnauthorizedError(AppError):
    """HTTP 401 authentication failure."""

    def __init__(self, message: str = "Authentication required.") -> None:
        super().__init__(message, status.HTTP_401_UNAUTHORIZED, "unauthorized")


class ForbiddenError(AppError):
    """HTTP 403 authorization failure."""

    def __init__(self, message: str = "Insufficient permissions.") -> None:
        super().__init__(message, status.HTTP_403_FORBIDDEN, "forbidden")


class NotFoundError(AppError):
    """HTTP 404 resource lookup failure."""

    def __init__(self, message: str = "Resource not found.") -> None:
        super().__init__(message, status.HTTP_404_NOT_FOUND, "not_found")


class ConflictError(AppError):
    """HTTP 409 state or uniqueness conflict."""

    def __init__(self, message: str = "Resource conflict.") -> None:
        super().__init__(message, status.HTTP_409_CONFLICT, "conflict")


class ServiceUnavailableError(AppError):
    """HTTP 503 temporary backend or database unavailability."""

    def __init__(self, message: str = "Service temporarily unavailable.") -> None:
        super().__init__(message, status.HTTP_503_SERVICE_UNAVAILABLE, "service_unavailable")


def register_error_handlers(app: FastAPI) -> None:
    """Attach consistent, non-leaking exception handlers to the FastAPI app."""

    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        headers: dict[str, str] | None = None
        if exc.status_code == status.HTTP_401_UNAUTHORIZED:
            headers = {"WWW-Authenticate": "Bearer"}
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code},
            headers=headers,
        )

    @app.exception_handler(OperationalError)
    @app.exception_handler(InterfaceError)
    async def handle_database_outage(_request: Request, _exc: Exception) -> JSONResponse:
        dispose_active_engine()
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "detail": "Database is temporarily unavailable.",
                "code": "service_unavailable",
            },
        )
