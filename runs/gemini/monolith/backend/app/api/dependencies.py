"""FastAPI dependency wiring for services, repositories, and auth guards."""

from collections.abc import Callable

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models.user import UserRole
from app.db.session import get_db
from app.repositories.application_repository import ApplicationRepository
from app.repositories.health_repository import HealthRepository
from app.repositories.job_repository import JobRepository
from app.repositories.user_repository import UserRepository
from app.services.application_service import ApplicationService
from app.services.auth_service import AuthenticatedUser, AuthService
from app.services.exceptions import InvalidTokenError
from app.services.health_service import HealthService
from app.services.job_service import JobService

_bearer_scheme = HTTPBearer(auto_error=False)


def get_health_service(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> HealthService:
    """Construct a HealthService backed by the request database session."""
    repository = HealthRepository(session=db)
    return HealthService(health_repository=repository, service_name=settings.app_name)


def get_auth_service(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthService:
    """Construct an AuthService backed by the request database session."""
    repository = UserRepository(session=db)
    return AuthService(
        user_repository=repository,
        secret_key=settings.secret_key,
        access_token_expire_minutes=settings.access_token_expire_minutes,
    )


def get_job_service(
    db: Session = Depends(get_db),
) -> JobService:
    """Construct a JobService backed by the request database session."""
    repository = JobRepository(session=db)
    return JobService(job_repository=repository)


def get_application_service(
    db: Session = Depends(get_db),
) -> ApplicationService:
    """Construct an ApplicationService backed by the request database session."""
    return ApplicationService(
        application_repository=ApplicationRepository(session=db),
        job_repository=JobRepository(session=db),
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    auth_service: AuthService = Depends(get_auth_service),
) -> AuthenticatedUser:
    """Authenticate the caller via Authorization: Bearer <access_token>."""
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials.strip()
    ):
        raise InvalidTokenError("Authentication credentials were not provided.")

    return auth_service.get_current_user_from_token(credentials.credentials.strip())


def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    auth_service: AuthService = Depends(get_auth_service),
) -> AuthenticatedUser | None:
    """Return the authenticated user if a valid Bearer token is provided, else None."""
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials.strip()
    ):
        return None

    try:
        return auth_service.get_current_user_from_token(credentials.credentials.strip())
    except InvalidTokenError:
        return None


def require_roles(
    *allowed_roles: UserRole | str,
) -> Callable[[AuthenticatedUser], AuthenticatedUser]:
    """Build a dependency enforcing that the authenticated user has an allowed role."""

    def _dependency(
        current_user: AuthenticatedUser = Depends(get_current_user),
    ) -> AuthenticatedUser:
        AuthService.ensure_role(current_user, allowed_roles)
        return current_user

    return _dependency


require_candidate = require_roles(UserRole.CANDIDATE)
require_employer = require_roles(UserRole.EMPLOYER)
