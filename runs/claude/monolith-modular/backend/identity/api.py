"""HTTP endpoints and request dependencies of the identity module (API layer)."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from identity.domain import AuthenticationRequiredError, User
from identity.passwords import password_hasher
from identity.schemas import LoginRequest, RegistrationRequest, TokenResponse, UserResponse
from identity.service import IdentityService
from identity.tokens import AccessTokenService
from shared.config import AccessTokenSettings, get_access_token_settings
from shared.database import get_session

router = APIRouter(prefix="/auth", tags=["auth"])

bearer_scheme = HTTPBearer(
    auto_error=False,
    description="Access token returned by `POST /api/auth/login`.",
)


def get_identity_service(
    session: Annotated[Session, Depends(get_session)],
    settings: Annotated[AccessTokenSettings, Depends(get_access_token_settings)],
) -> IdentityService:
    return IdentityService(session, password_hasher, AccessTokenService(settings))


IdentityServiceDep = Annotated[IdentityService, Depends(get_identity_service)]


def authenticate_request(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    service: IdentityServiceDep,
) -> User:
    """Resolve ``Authorization: Bearer <token>`` to the user, or respond 401."""
    if credentials is None:
        raise AuthenticationRequiredError
    return service.authenticate(credentials.credentials)


CurrentUser = Annotated[User, Depends(authenticate_request)]


def authenticate_request_if_present(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    service: IdentityServiceDep,
) -> User | None:
    """Resolve an optional bearer token: ``None`` without one, 401 if it is invalid."""
    if credentials is None:
        return None
    return service.authenticate(credentials.credentials)


OptionalCurrentUser = Annotated[User | None, Depends(authenticate_request_if_present)]

UNAUTHORIZED_RESPONSE: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Not authenticated"},
}


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    summary="Create an account",
    responses={status.HTTP_409_CONFLICT: {"description": "Email address already registered"}},
)
def register(payload: RegistrationRequest, service: IdentityServiceDep) -> UserResponse:
    user = service.register(email=payload.email, password=payload.password, role=payload.role)
    return UserResponse.from_user(user)


@router.post("/login", summary="Authenticate a user", responses=UNAUTHORIZED_RESPONSE)
def login(payload: LoginRequest, service: IdentityServiceDep) -> TokenResponse:
    token = service.login(email=payload.email, password=payload.password)
    return TokenResponse.from_token(token)


@router.get("/me", summary="Retrieve the current user", responses=UNAUTHORIZED_RESPONSE)
def read_current_user(user: CurrentUser) -> UserResponse:
    return UserResponse.from_user(user)
