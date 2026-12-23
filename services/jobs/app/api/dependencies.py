"""FastAPI dependency providers wiring the API layer to the service layer."""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.repositories.database_health import DatabaseHealthRepository
from app.security.tokens import AccessTokenVerifier, InvalidAccessTokenError, Principal
from app.services.health import HealthService
from app.services.jobs import JobService


def get_health_service(request: Request) -> HealthService:
    settings: Settings = request.app.state.settings
    probe = DatabaseHealthRepository(
        request.app.state.engine, timeout_seconds=settings.health_check_timeout_seconds
    )
    return HealthService(settings.service_name, probe)


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    async with request.app.state.session_factory() as session:
        yield session


def get_job_service(
    request: Request, session: Annotated[AsyncSession, Depends(get_session)]
) -> JobService:
    state = request.app.state
    return JobService(session, producer=state.settings.service_name, flusher=state.outbox_relay)


bearer_scheme = HTTPBearer(
    auto_error=False, description="Access token issued by POST /api/auth/login"
)


class AuthenticationRequiredError(Exception):
    """The request has no valid access token (HTTP 401)."""


def _verify(request: Request, credentials: HTTPAuthorizationCredentials) -> Principal:
    verifier: AccessTokenVerifier = request.app.state.token_verifier
    try:
        return verifier.verify(credentials.credentials)
    except InvalidAccessTokenError as exc:
        raise AuthenticationRequiredError from exc


def get_current_principal(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Principal:
    """Authenticate the caller from ``Authorization: Bearer <token>`` (verified locally).

    Role and ownership rules are enforced by the service layer.
    """
    if credentials is None:
        raise AuthenticationRequiredError
    return _verify(request, credentials)


def get_optional_principal(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Principal | None:
    """For public endpoints: anonymous without a token, but a supplied token must be valid."""
    return None if credentials is None else _verify(request, credentials)


CurrentPrincipal = Annotated[Principal, Depends(get_current_principal)]
OptionalPrincipal = Annotated[Principal | None, Depends(get_optional_principal)]
JobServiceDep = Annotated[JobService, Depends(get_job_service)]
