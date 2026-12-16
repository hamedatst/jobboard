"""Centralized HTTP exception handlers that hide internal details."""

import logging

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.exc import (
    DisconnectionError,
    InterfaceError,
    OperationalError,
)
from sqlalchemy.exc import (
    TimeoutError as SQLAlchemyTimeoutError,
)

from app.services.exceptions import (
    AuthenticationError,
    AuthorizationError,
    ConflictError,
    NotFoundError,
)

logger = logging.getLogger(__name__)


def _database_unavailable_response(request: Request, exc: Exception) -> JSONResponse:
    logger.warning(
        "Database unavailable while processing %s %s (%s)",
        request.method,
        request.url.path,
        exc.__class__.__name__,
    )
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": "Database service is temporarily unavailable. Please try again later."},
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Attach domain, database-outage, and fallback exception handlers to the FastAPI app."""

    @app.exception_handler(AuthenticationError)
    async def authentication_error_handler(
        _request: Request,
        exc: AuthenticationError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": exc.message},
            headers={"WWW-Authenticate": "Bearer"},
        )

    @app.exception_handler(AuthorizationError)
    async def authorization_error_handler(
        _request: Request,
        exc: AuthorizationError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={"detail": exc.message},
        )

    @app.exception_handler(NotFoundError)
    async def not_found_error_handler(
        _request: Request,
        exc: NotFoundError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": exc.message},
        )

    @app.exception_handler(ConflictError)
    async def conflict_error_handler(
        _request: Request,
        exc: ConflictError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": exc.message},
        )

    @app.exception_handler(OperationalError)
    async def operational_error_handler(
        request: Request,
        exc: OperationalError,
    ) -> JSONResponse:
        return _database_unavailable_response(request, exc)

    @app.exception_handler(InterfaceError)
    async def interface_error_handler(
        request: Request,
        exc: InterfaceError,
    ) -> JSONResponse:
        return _database_unavailable_response(request, exc)

    @app.exception_handler(DisconnectionError)
    async def disconnection_error_handler(
        request: Request,
        exc: DisconnectionError,
    ) -> JSONResponse:
        return _database_unavailable_response(request, exc)

    @app.exception_handler(SQLAlchemyTimeoutError)
    async def db_timeout_error_handler(
        request: Request,
        exc: SQLAlchemyTimeoutError,
    ) -> JSONResponse:
        return _database_unavailable_response(request, exc)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error while processing %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An unexpected internal error occurred."},
        )
