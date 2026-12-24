"""Translation of domain and infrastructure errors into HTTP responses.

Error bodies use ``{"detail": ...}`` and never echo submitted values (such as passwords) or
internal details.
"""

import logging
from typing import Any, cast

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError, OperationalError

from app.api.dependencies import AuthenticationRequiredError
from app.services.accounts import (
    AccountNotFoundError,
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
)

logger = logging.getLogger(__name__)

BEARER_CHALLENGE = {"WWW-Authenticate": "Bearer"}


def _detail(status_code: int, detail: Any, headers: dict[str, str] | None = None) -> JSONResponse:
    return JSONResponse({"detail": detail}, status_code=status_code, headers=headers)


async def _validation_error(request: Request, exc: Exception) -> JSONResponse:
    # Only location, message and type are returned: the submitted input is never echoed.
    errors = [
        {"loc": list(error["loc"]), "msg": error["msg"], "type": error["type"]}
        for error in cast(RequestValidationError, exc).errors()
    ]
    return _detail(status.HTTP_422_UNPROCESSABLE_CONTENT, jsonable_encoder(errors))


async def _email_taken(request: Request, exc: Exception) -> JSONResponse:
    return _detail(status.HTTP_409_CONFLICT, "An account with this email address already exists.")


async def _invalid_credentials(request: Request, exc: Exception) -> JSONResponse:
    return _detail(
        status.HTTP_401_UNAUTHORIZED, "Incorrect email or password.", headers=BEARER_CHALLENGE
    )


async def _authentication_required(request: Request, exc: Exception) -> JSONResponse:
    return _detail(
        status.HTTP_401_UNAUTHORIZED,
        "Authentication required: provide a valid access token.",
        headers=BEARER_CHALLENGE,
    )


async def _database_unavailable(request: Request, exc: Exception) -> JSONResponse:
    logger.warning(
        "Database unavailable while handling %s: %s", request.url.path, type(exc).__name__
    )
    return _detail(status.HTTP_503_SERVICE_UNAVAILABLE, "The service is temporarily unavailable.")


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(EmailAlreadyRegisteredError, _email_taken)
    app.add_exception_handler(InvalidCredentialsError, _invalid_credentials)
    app.add_exception_handler(AuthenticationRequiredError, _authentication_required)
    app.add_exception_handler(AccountNotFoundError, _authentication_required)
    for error in (OperationalError, InterfaceError, OSError):
        app.add_exception_handler(error, _database_unavailable)
