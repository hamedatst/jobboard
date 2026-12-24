"""Account endpoints: registration, login and current user.

Logout is client-side only (the frontend discards the token), so there is no logout endpoint.
"""

from typing import Any

from fastapi import APIRouter, status

from app.api.dependencies import AccountServiceDep, CurrentPrincipal
from app.schemas.auth import LoginRequest, LoginResponse, RegisterRequest, UserResponse

router = APIRouter(prefix="/api/auth", tags=["auth"])

UNAUTHORIZED: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Missing or invalid credentials"}
}


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    responses={status.HTTP_409_CONFLICT: {"description": "Email address already registered"}},
)
async def register(payload: RegisterRequest, accounts: AccountServiceDep) -> UserResponse:
    user = await accounts.register(
        email=payload.email, password=payload.password, role=payload.role
    )
    return UserResponse.from_user(user)


@router.post("/login", responses=UNAUTHORIZED)
async def login(payload: LoginRequest, accounts: AccountServiceDep) -> LoginResponse:
    result = await accounts.login(email=payload.email, password=payload.password)
    return LoginResponse.create(result.user, result.token)


@router.get("/me", responses=UNAUTHORIZED)
async def current_user(principal: CurrentPrincipal, accounts: AccountServiceDep) -> UserResponse:
    return UserResponse.from_user(await accounts.get_account(principal.user_id))
