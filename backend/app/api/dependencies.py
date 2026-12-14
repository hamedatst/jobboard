"""FastAPI dependency providers wiring API routes to services and repositories."""

from collections.abc import Callable, Generator
from typing import Annotated, cast

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.db.models import User, UserRole
from app.repositories.application_repository import ApplicationRepository
from app.repositories.health_repository import HealthRepository
from app.repositories.job_repository import JobRepository
from app.repositories.user_repository import UserRepository
from app.services.application_service import ApplicationService
from app.services.auth_service import AuthService
from app.services.exceptions import AuthenticationError, AuthorizationError
from app.services.health_service import HealthService
from app.services.job_service import JobService

bearer_scheme = HTTPBearer(auto_error=False)


def get_app_settings(request: Request) -> Settings:
    """Retrieve application settings attached to FastAPI state."""
    return cast(Settings, request.app.state.settings)


def get_db_engine(request: Request) -> Engine:
    """Retrieve SQLAlchemy engine attached to FastAPI state."""
    return cast(Engine, request.app.state.engine)


def get_db_session(request: Request) -> Generator[Session, None, None]:
    """Yield a database session and ensure it is always closed after request completion."""
    session_factory = cast(sessionmaker[Session], request.app.state.session_factory)
    session = session_factory()
    try:
        yield session
    finally:
        session.close()


DbSessionDep = Annotated[Session, Depends(get_db_session)]
DbEngineDep = Annotated[Engine, Depends(get_db_engine)]
SettingsDep = Annotated[Settings, Depends(get_app_settings)]


def get_health_repository(
    session: DbSessionDep,
    engine: DbEngineDep,
) -> HealthRepository:
    """Provide HealthRepository instance for health checks."""
    return HealthRepository(session=session, engine=engine)


HealthRepositoryDep = Annotated[HealthRepository, Depends(get_health_repository)]


def get_health_service(
    repository: HealthRepositoryDep,
    settings: SettingsDep,
) -> HealthService:
    """Provide HealthService instance for health endpoints."""
    return HealthService(repository=repository, service_name=settings.app_name)


HealthServiceDep = Annotated[HealthService, Depends(get_health_service)]


def get_user_repository(session: DbSessionDep) -> UserRepository:
    """Provide UserRepository instance for account persistence."""
    return UserRepository(session=session)


UserRepositoryDep = Annotated[UserRepository, Depends(get_user_repository)]


def get_auth_service(
    repository: UserRepositoryDep,
    settings: SettingsDep,
) -> AuthService:
    """Provide AuthService instance for registration, login, and authorization."""
    return AuthService(
        repository=repository,
        jwt_secret_key=settings.jwt_secret_key,
        access_token_expire_minutes=settings.access_token_expire_minutes,
    )


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    auth_service: AuthServiceDep,
) -> User:
    """Authenticate the caller via Bearer JWT and return the active User."""
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials.strip()
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        return auth_service.get_current_user(credentials.credentials)
    except AuthenticationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


CurrentUserDep = Annotated[User, Depends(get_current_user)]


def get_optional_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    auth_service: AuthServiceDep,
) -> User | None:
    """Resolve authenticated user when a valid Bearer JWT is supplied, else None."""
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials.strip()
    ):
        return None

    try:
        return auth_service.get_current_user(credentials.credentials)
    except AuthenticationError:
        return None


OptionalCurrentUserDep = Annotated[User | None, Depends(get_optional_current_user)]


def require_roles(*allowed_roles: UserRole) -> Callable[[CurrentUserDep, AuthServiceDep], User]:
    """Create a FastAPI dependency enforcing that the caller holds one of allowed_roles."""

    def _role_dependency(
        current_user: CurrentUserDep,
        auth_service: AuthServiceDep,
    ) -> User:
        try:
            return auth_service.ensure_role(current_user, allowed_roles)
        except AuthorizationError as exc:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=str(exc),
            ) from exc

    return _role_dependency


RequireCandidateDep = Annotated[User, Depends(require_roles(UserRole.CANDIDATE))]
RequireEmployerDep = Annotated[User, Depends(require_roles(UserRole.EMPLOYER))]


def get_job_repository(session: DbSessionDep) -> JobRepository:
    """Provide JobRepository instance for job persistence and search."""
    return JobRepository(session=session)


JobRepositoryDep = Annotated[JobRepository, Depends(get_job_repository)]


def get_job_service(repository: JobRepositoryDep) -> JobService:
    """Provide JobService instance for job management and public search."""
    return JobService(repository=repository)


JobServiceDep = Annotated[JobService, Depends(get_job_service)]


def get_application_repository(session: DbSessionDep) -> ApplicationRepository:
    """Provide ApplicationRepository instance for application persistence."""
    return ApplicationRepository(session=session)


ApplicationRepositoryDep = Annotated[
    ApplicationRepository, Depends(get_application_repository)
]


def get_application_service(
    application_repository: ApplicationRepositoryDep,
    job_repository: JobRepositoryDep,
) -> ApplicationService:
    """Provide ApplicationService instance for submission and review workflows."""
    return ApplicationService(
        application_repository=application_repository,
        job_repository=job_repository,
    )


ApplicationServiceDep = Annotated[ApplicationService, Depends(get_application_service)]
