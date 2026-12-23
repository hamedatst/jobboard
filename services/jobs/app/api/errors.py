"""Translation of domain and infrastructure errors into HTTP responses.

Error bodies use ``{"detail": ...}``. They never echo submitted values, reveal why a token
was rejected, or expose internal details.
"""

import logging
from typing import Any, cast

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError, OperationalError

from app.api.dependencies import AuthenticationRequiredError
from app.services.jobs import EmployerRequiredError, JobNotFoundError, NotJobOwnerError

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


async def _authentication_required(request: Request, exc: Exception) -> JSONResponse:
    return _detail(
        status.HTTP_401_UNAUTHORIZED,
        "Authentication required: provide a valid access token.",
        headers=BEARER_CHALLENGE,
    )


async def _employer_required(request: Request, exc: Exception) -> JSONResponse:
    return _detail(status.HTTP_403_FORBIDDEN, "Only employer accounts can manage job postings.")


async def _not_owner(request: Request, exc: Exception) -> JSONResponse:
    return _detail(status.HTTP_403_FORBIDDEN, "You can only change your own job postings.")


async def _job_not_found(request: Request, exc: Exception) -> JSONResponse:
    return _detail(status.HTTP_404_NOT_FOUND, "Job not found.")


async def _database_unavailable(request: Request, exc: Exception) -> JSONResponse:
    logger.warning(
        "Database unavailable while handling %s: %s", request.url.path, type(exc).__name__
    )
    return _detail(status.HTTP_503_SERVICE_UNAVAILABLE, "The service is temporarily unavailable.")


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(AuthenticationRequiredError, _authentication_required)
    app.add_exception_handler(EmployerRequiredError, _employer_required)
    app.add_exception_handler(NotJobOwnerError, _not_owner)
    app.add_exception_handler(JobNotFoundError, _job_not_found)
    for error in (OperationalError, InterfaceError, OSError):
        app.add_exception_handler(error, _database_unavailable)
