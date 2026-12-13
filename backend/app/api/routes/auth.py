"""Registration, login, and current-user endpoints.

Logout has no endpoint: the frontend discards its access token (SRS).
"""

from typing import Any

from fastapi import APIRouter, Response, status

from app.api.dependencies import AuthServiceDep, CurrentUser
from app.schemas.auth import AccessTokenResponse, LoginRequest, RegisterRequest, UserResponse
from app.schemas.errors import ErrorResponse

router = APIRouter(prefix="/auth", tags=["auth"])

_UNAUTHENTICATED: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {
        "model": ErrorResponse,
        "description": "Missing, invalid, or expired access token.",
    },
}


def _prevent_caching(response: Response) -> None:
    """Credentials and account data must not be stored by browsers or proxies."""
    response.headers["Cache-Control"] = "no-store"


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    summary="Create an account",
    responses={
        status.HTTP_409_CONFLICT: {
            "model": ErrorResponse,
            "description": "The email address is already registered (case-insensitive).",
        },
    },
)
def register(payload: RegisterRequest, service: AuthServiceDep) -> UserResponse:
    user = service.register(email=payload.email, password=payload.password, role=payload.role)
    return UserResponse.model_validate(user)


@router.post(
    "/login",
    summary="Authenticate a user",
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Incorrect email address or password.",
        },
    },
)
def log_in(
    payload: LoginRequest,
    service: AuthServiceDep,
    response: Response,
) -> AccessTokenResponse:
    issued = service.log_in(email=payload.email, password=payload.password)
    _prevent_caching(response)
    return AccessTokenResponse(access_token=issued.token, expires_in=issued.expires_in_seconds)


@router.get("/me", summary="Retrieve the current user", responses=_UNAUTHENTICATED)
def read_current_user(user: CurrentUser, response: Response) -> UserResponse:
    _prevent_caching(response)
    return UserResponse.model_validate(user)
