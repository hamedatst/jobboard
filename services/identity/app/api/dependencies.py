"""FastAPI dependency providers wiring the API layer to the service layer."""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.repositories.database_health import DatabaseHealthRepository
from app.security.tokens import AccessTokenVerifier, InvalidAccessTokenError, Principal
from app.services.accounts import AccountService
from app.services.health import HealthService

bearer_scheme = HTTPBearer(auto_error=False, description="Access token from POST /api/auth/login")


class AuthenticationRequiredError(Exception):
    """The request has no valid access token."""


def get_health_service(request: Request) -> HealthService:
    settings: Settings = request.app.state.settings
    probe = DatabaseHealthRepository(
        request.app.state.engine, timeout_seconds=settings.health_check_timeout_seconds
    )
    return HealthService(settings.service_name, probe)


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    async with request.app.state.session_factory() as session:
        yield session


def get_account_service(
    request: Request, session: Annotated[AsyncSession, Depends(get_session)]
) -> AccountService:
    state = request.app.state
    return AccountService(
        session,
        state.password_hasher,
        state.token_issuer,
        producer=state.settings.service_name,
        flusher=state.outbox_relay,
    )


def get_current_principal(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Principal:
    """Authenticate the caller from ``Authorization: Bearer <token>`` (verified locally)."""
    if credentials is None:
        raise AuthenticationRequiredError
    verifier: AccessTokenVerifier = request.app.state.token_verifier
    try:
        return verifier.verify(credentials.credentials)
    except InvalidAccessTokenError as exc:
        raise AuthenticationRequiredError from exc


AccountServiceDep = Annotated[AccountService, Depends(get_account_service)]
CurrentPrincipal = Annotated[Principal, Depends(get_current_principal)]
