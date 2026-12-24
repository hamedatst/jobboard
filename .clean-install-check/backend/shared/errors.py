"""Technical error types and their mapping to HTTP responses.

Modules raise subclasses of :class:`ApplicationError` from their service layer;
the composition root registers the handlers below so that every error is
returned as JSON with a consistent shape and without internal details.
"""

import logging
from typing import Any, ClassVar

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

logger = logging.getLogger(__name__)

SERVICE_UNAVAILABLE_MESSAGE = "The service is temporarily unavailable. Please try again shortly."
INTERNAL_ERROR_MESSAGE = "An unexpected error occurred. Please try again later."
VALUE_ERROR_PREFIX = "Value error, "


class ApplicationError(Exception):
    """Base class for expected errors that map to a specific HTTP status."""

    status_code: ClassVar[int] = status.HTTP_400_BAD_REQUEST
    default_message: ClassVar[str] = "The request could not be processed."

    def __init__(self, message: str | None = None) -> None:
        self.message = message or self.default_message
        super().__init__(self.message)


class AuthenticationError(ApplicationError):
    """Missing, invalid or expired credentials (HTTP 401)."""

    status_code = status.HTTP_401_UNAUTHORIZED
    default_message = "Authentication is required."


class PermissionDeniedError(ApplicationError):
    """Authenticated, but not allowed to perform the operation (HTTP 403)."""

    status_code = status.HTTP_403_FORBIDDEN
    default_message = "You do not have permission to perform this action."


class NotFoundError(ApplicationError):
    """The requested resource does not exist (HTTP 404)."""

    status_code = status.HTTP_404_NOT_FOUND
    default_message = "The requested resource was not found."


class ConflictError(ApplicationError):
    """The request conflicts with the current state, e.g. a duplicate (HTTP 409)."""

    status_code = status.HTTP_409_CONFLICT
    default_message = "The request conflicts with the current state of the resource."


def _error_response(
    status_code: int, detail: Any, headers: dict[str, str] | None = None
) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"detail": detail}, headers=headers)


# Starlette types every handler as accepting ``Exception``; each handler below is
# registered for one exception class and re-raises anything else unchanged.


async def _handle_application_error(_: Request, error: Exception) -> JSONResponse:
    if not isinstance(error, ApplicationError):
        raise error
    headers = {"WWW-Authenticate": "Bearer"} if isinstance(error, AuthenticationError) else None
    return _error_response(error.status_code, error.message, headers)


async def _handle_validation_error(_: Request, error: Exception) -> JSONResponse:
    """Return 422 with field locations and messages, never echoing the input values."""
    if not isinstance(error, RequestValidationError):
        raise error
    details = [
        {
            "loc": list(item.get("loc", ())),
            "msg": str(item.get("msg", "Invalid value.")).removeprefix(VALUE_ERROR_PREFIX),
            "type": item.get("type", "value_error"),
        }
        for item in error.errors()
    ]
    return _error_response(status.HTTP_422_UNPROCESSABLE_CONTENT, jsonable_encoder(details))


async def _handle_database_unavailable(_: Request, error: Exception) -> JSONResponse:
    logger.warning("Database operation failed: %s", type(error).__name__)
    return _error_response(status.HTTP_503_SERVICE_UNAVAILABLE, SERVICE_UNAVAILABLE_MESSAGE)


async def _handle_unexpected_error(_: Request, error: Exception) -> JSONResponse:
    logger.exception("Unhandled error", exc_info=error)
    return _error_response(status.HTTP_500_INTERNAL_SERVER_ERROR, INTERNAL_ERROR_MESSAGE)


def register_error_handlers(app: FastAPI) -> None:
    """Install the JSON error handlers on the application."""
    app.add_exception_handler(ApplicationError, _handle_application_error)
    app.add_exception_handler(RequestValidationError, _handle_validation_error)
    app.add_exception_handler(OperationalError, _handle_database_unavailable)
    app.add_exception_handler(Exception, _handle_unexpected_error)
