"""Authentication and current-user HTTP routes."""

from fastapi import APIRouter, Depends, status

from app.api.dependencies import get_auth_service, get_current_user
from app.api.schemas.auth import LoginRequest, LoginResponse, RegisterRequest, UserResponse
from app.services.auth_service import AuthenticatedUser, AuthService

router = APIRouter(prefix="/auth", tags=["auth"])


def _to_user_response(user: AuthenticatedUser) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        role=user.role.value,
        created_at=user.created_at,
    )


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new Candidate or Employer account",
    responses={
        status.HTTP_201_CREATED: {"description": "Account created successfully."},
        status.HTTP_409_CONFLICT: {"description": "Email address is already registered."},
        422: {"description": "Invalid registration input."},
    },
)
def register(
    payload: RegisterRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> UserResponse:
    """Create a new user account and return the public user object."""
    created_user = auth_service.register(
        email=payload.email,
        password=payload.password,
        role=payload.role,
    )
    return _to_user_response(created_user)


@router.post(
    "/login",
    response_model=LoginResponse,
    status_code=status.HTTP_200_OK,
    summary="Authenticate a registered user",
    responses={
        status.HTTP_200_OK: {"description": "Authentication succeeded."},
        status.HTTP_401_UNAUTHORIZED: {"description": "Invalid email or password."},
        422: {"description": "Invalid login input."},
    },
)
def login(
    payload: LoginRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> LoginResponse:
    """Verify credentials and return a signed bearer access token."""
    result = auth_service.login(email=payload.email, password=payload.password)
    return LoginResponse(
        access_token=result.access_token,
        token_type="bearer",
        expires_in=result.expires_in,
        user=_to_user_response(result.user),
    )


@router.get(
    "/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve the currently authenticated user",
    responses={
        status.HTTP_200_OK: {"description": "Authenticated user details."},
        status.HTTP_401_UNAUTHORIZED: {
            "description": "Missing, invalid, or expired access token."
        },
    },
)
def get_me(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> UserResponse:
    """Return the authenticated user corresponding to the supplied Bearer token."""
    return _to_user_response(current_user)
