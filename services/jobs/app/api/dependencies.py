"""FastAPI dependency providers wiring the API layer to the service layer."""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings
from app.domain import Role
from app.repositories.database_health import DatabaseHealthRepository
from app.security.tokens import AccessTokenVerifier, InvalidAccessTokenError, Principal
from app.services.health import HealthService


def get_health_service(request: Request) -> HealthService:
    settings: Settings = request.app.state.settings
    probe = DatabaseHealthRepository(
        request.app.state.engine, timeout_seconds=settings.health_check_timeout_seconds
    )
    return HealthService(settings.service_name, probe)


bearer_scheme = HTTPBearer(
    auto_error=False, description="Access token issued by POST /api/auth/login"
)


class AuthenticationRequiredError(Exception):
    """The request has no valid access token (HTTP 401)."""


class PermissionDeniedError(Exception):
    """The caller is authenticated but their role may not perform the operation (HTTP 403)."""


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


CurrentPrincipal = Annotated[Principal, Depends(get_current_principal)]


def require_role(role: Role) -> Callable[[Principal], Principal]:
    """Dependency factory: authenticate the caller and require ``role`` (else HTTP 403)."""

    def dependency(principal: CurrentPrincipal) -> Principal:
        if principal.role is not role:
            raise PermissionDeniedError
        return principal

    return dependency


CandidatePrincipal = Annotated[Principal, Depends(require_role(Role.CANDIDATE))]
EmployerPrincipal = Annotated[Principal, Depends(require_role(Role.EMPLOYER))]
