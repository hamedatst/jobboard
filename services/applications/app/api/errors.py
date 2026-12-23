"""Translation of domain and infrastructure errors into HTTP responses.

Error bodies use ``{"detail": ...}``. They never echo submitted values, reveal why a token
was rejected, or expose internal details. The two kinds of conflict (HTTP 409) also carry a
``code`` so that clients can tell them apart without parsing the message.
"""

import logging
from typing import Any, cast

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError, OperationalError

from app.api.dependencies import AuthenticationRequiredError
from app.services.applications import (
    ApplicationNotFoundError,
    CandidateRequiredError,
    DuplicateApplicationError,
    EmployerRequiredError,
    JobClosedError,
    JobNotFoundError,
    NotJobOwnerError,
)

logger = logging.getLogger(__name__)

BEARER_CHALLENGE = {"WWW-Authenticate": "Bearer"}

# Fixed responses of the domain errors: exception type -> (status, detail, optional code).
DOMAIN_ERRORS: dict[type[Exception], tuple[int, str, str | None]] = {
    CandidateRequiredError: (
        status.HTTP_403_FORBIDDEN,
        "Only candidate accounts can apply for jobs and track applications.",
        None,
    ),
    EmployerRequiredError: (
        status.HTTP_403_FORBIDDEN,
        "Only employer accounts can review applications.",
        None,
    ),
    NotJobOwnerError: (
        status.HTTP_403_FORBIDDEN,
        "You can only review applications to your own job postings.",
        None,
    ),
    JobNotFoundError: (status.HTTP_404_NOT_FOUND, "Job not found.", None),
    ApplicationNotFoundError: (status.HTTP_404_NOT_FOUND, "Application not found.", None),
    DuplicateApplicationError: (
        status.HTTP_409_CONFLICT,
        "You have already applied for this job.",
        "duplicate_application",
    ),
    JobClosedError: (
        status.HTTP_409_CONFLICT,
        "This job is closed and no longer accepts applications.",
        "job_closed",
    ),
}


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


async def _domain_error(request: Request, exc: Exception) -> JSONResponse:
    status_code, detail, code = DOMAIN_ERRORS[type(exc)]
    body: dict[str, str] = {"detail": detail}
    if code is not None:
        body["code"] = code
    return JSONResponse(body, status_code=status_code)


async def _database_unavailable(request: Request, exc: Exception) -> JSONResponse:
    logger.warning(
        "Database unavailable while handling %s: %s", request.url.path, type(exc).__name__
    )
    return _detail(status.HTTP_503_SERVICE_UNAVAILABLE, "The service is temporarily unavailable.")


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(AuthenticationRequiredError, _authentication_required)
    for domain_error in DOMAIN_ERRORS:
        app.add_exception_handler(domain_error, _domain_error)
    for error in (OperationalError, InterfaceError, OSError):
        app.add_exception_handler(error, _database_unavailable)
