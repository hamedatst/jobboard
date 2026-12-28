"""HTTP routes for the `identity` module."""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from identity.api.schemas import LoginRequest, LoginResponse, RegisterRequest, UserResponse
from identity.service import use_cases
from shared.config import Settings, get_settings
from shared.database import DbSession, get_db
from shared.security import AuthenticatedPrincipal, get_current_principal

router = APIRouter(prefix="/api/auth", tags=["identity"])


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    db: Annotated[DbSession, Depends(get_db)],
) -> UserResponse:
    """Create a new Candidate or Employer account."""
    account = use_cases.register_user(
        db,
        email=str(payload.email),
        password=payload.password,
        role=payload.role,
    )
    return UserResponse.from_account(account)


@router.post(
    "/login",
    response_model=LoginResponse,
    status_code=status.HTTP_200_OK,
)
def login(
    payload: LoginRequest,
    db: Annotated[DbSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> LoginResponse:
    """Authenticate an existing account and return a signed bearer access token."""
    result = use_cases.authenticate_user(
        db,
        email=str(payload.email),
        password=payload.password,
        settings=settings,
    )
    return LoginResponse(
        access_token=result.access_token,
        user=UserResponse.from_account(result.user),
    )


@router.get(
    "/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
)
def get_me(
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_principal)],
    db: Annotated[DbSession, Depends(get_db)],
) -> UserResponse:
    """Return the currently authenticated user's account information."""
    account = use_cases.get_current_user(db, principal=principal)
    return UserResponse.from_account(account)
