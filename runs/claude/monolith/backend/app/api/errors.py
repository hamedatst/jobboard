"""Translation of exceptions into HTTP error responses.

Every error body has the form ``{"detail": ...}`` and never includes submitted values,
stack traces, SQL, or connection details.
"""

import logging
from dataclasses import dataclass

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

from app.domain.errors import (
    ApplicationAlreadyExistsError,
    ApplicationNotFoundError,
    AuthenticationRequiredError,
    DomainError,
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
    JobClosedError,
    JobNotFoundError,
    PermissionDeniedError,
)

logger = logging.getLogger(__name__)

# RFC 6750: 401 responses to Bearer-protected resources name the expected scheme.
_BEARER_CHALLENGE = {"WWW-Authenticate": "Bearer"}


@dataclass(frozen=True, slots=True)
class ErrorMapping:
    status_code: int
    detail: str
    headers: dict[str, str] | None = None


DOMAIN_ERROR_MAPPINGS: dict[type[DomainError], ErrorMapping] = {
    EmailAlreadyRegisteredError: ErrorMapping(
        status.HTTP_409_CONFLICT,
        "An account with this email address already exists.",
    ),
    InvalidCredentialsError: ErrorMapping(
        status.HTTP_401_UNAUTHORIZED,
        "Incorrect email address or password.",
        _BEARER_CHALLENGE,
    ),
    AuthenticationRequiredError: ErrorMapping(
        status.HTTP_401_UNAUTHORIZED,
        "Authentication required. Log in and try again.",
        _BEARER_CHALLENGE,
    ),
    PermissionDeniedError: ErrorMapping(
        status.HTTP_403_FORBIDDEN,
        "You do not have permission to perform this action.",
    ),
    JobNotFoundError: ErrorMapping(
        status.HTTP_404_NOT_FOUND,
        "The requested job was not found.",
    ),
    JobClosedError: ErrorMapping(
        status.HTTP_409_CONFLICT,
        "This job is closed and no longer accepts applications.",
    ),
    ApplicationAlreadyExistsError: ErrorMapping(
        status.HTTP_409_CONFLICT,
        "You have already applied for this job.",
    ),
    ApplicationNotFoundError: ErrorMapping(
        status.HTTP_404_NOT_FOUND,
        "The requested application was not found.",
    ),
}

_UNEXPECTED_DOMAIN_ERROR = ErrorMapping(
    status.HTTP_400_BAD_REQUEST,
    "The request could not be completed.",
)


def _mapping_for(error: DomainError) -> ErrorMapping:
    for error_type in type(error).__mro__:
        mapping = DOMAIN_ERROR_MAPPINGS.get(error_type)
        if mapping is not None:
            return mapping
    return _UNEXPECTED_DOMAIN_ERROR


def _domain_error_response(error: DomainError) -> JSONResponse:
    mapping = _mapping_for(error)
    return JSONResponse(
        {"detail": mapping.detail},
        status_code=mapping.status_code,
        headers=mapping.headers,
    )


def _validation_error_response(error: RequestValidationError) -> JSONResponse:
    """Report which fields are invalid and why, without echoing the submitted values."""
    details = [
        {"loc": item["loc"], "msg": item["msg"], "type": item["type"]} for item in error.errors()
    ]
    return JSONResponse(
        {"detail": jsonable_encoder(details)},
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
    )


def _database_unavailable_response(error: OperationalError) -> JSONResponse:
    # Log only the exception type: driver messages may contain connection details.
    logger.warning("Database operation failed: %s", type(error).__name__)
    return JSONResponse(
        {"detail": "The service is temporarily unavailable. Please try again shortly."},
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(DomainError)
    async def handle_domain_error(_request: Request, error: DomainError) -> JSONResponse:
        return _domain_error_response(error)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, error: RequestValidationError
    ) -> JSONResponse:
        return _validation_error_response(error)

    @app.exception_handler(OperationalError)
    async def handle_database_unavailable(
        _request: Request, error: OperationalError
    ) -> JSONResponse:
        return _database_unavailable_response(error)

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, _error: Exception) -> JSONResponse:
        # The server still logs the exception with its traceback.
        return JSONResponse(
            {"detail": "An unexpected error occurred."},
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
