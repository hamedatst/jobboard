"""Authentication and account API routes."""

from fastapi import APIRouter, HTTPException, status

from app.api.dependencies import AuthServiceDep, CurrentUserDep
from app.api.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.services.exceptions import DuplicateEmailError, InvalidCredentialsError

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_409_CONFLICT: {"description": "Email address already registered."},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid registration input."},
    },
    summary="Register a new Candidate or Employer account",
)
def register(
    payload: RegisterRequest,
    auth_service: AuthServiceDep,
) -> UserResponse:
    """Create a new user account with hashed credentials."""
    try:
        user = auth_service.register_user(
            email=str(payload.email),
            password=payload.password,
            role=payload.role,
        )
    except DuplicateEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return UserResponse.model_validate(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Invalid email or password."},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid login payload."},
    },
    summary="Authenticate with email and password",
)
def login(
    payload: LoginRequest,
    auth_service: AuthServiceDep,
) -> TokenResponse:
    """Verify user credentials and issue a Bearer access token."""
    try:
        result = auth_service.authenticate_user(
            email=str(payload.email),
            password=payload.password,
        )
    except InvalidCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    return TokenResponse(
        access_token=result.access_token,
        token_type=result.token_type,
        expires_in=result.expires_in,
        user=UserResponse.model_validate(result.user),
    )


@router.get(
    "/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Missing or invalid access token."},
    },
    summary="Retrieve current authenticated user",
)
def get_me(current_user: CurrentUserDep) -> UserResponse:
    """Return profile information for the currently authenticated account."""
    return UserResponse.model_validate(current_user)
