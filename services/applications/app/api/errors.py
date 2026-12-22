"""Translation of authentication and authorization failures into HTTP responses.

Error bodies use ``{"detail": ...}`` and never reveal why a token was rejected.
"""

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

from app.api.dependencies import AuthenticationRequiredError, PermissionDeniedError

BEARER_CHALLENGE = {"WWW-Authenticate": "Bearer"}


async def _authentication_required(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        {"detail": "Authentication required: provide a valid access token."},
        status_code=status.HTTP_401_UNAUTHORIZED,
        headers=BEARER_CHALLENGE,
    )


async def _permission_denied(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        {"detail": "Your account role does not allow this action."},
        status_code=status.HTTP_403_FORBIDDEN,
    )


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AuthenticationRequiredError, _authentication_required)
    app.add_exception_handler(PermissionDeniedError, _permission_denied)
