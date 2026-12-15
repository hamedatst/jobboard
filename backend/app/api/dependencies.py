"""FastAPI dependencies that wire the API layer to services and repositories."""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.passwords import PasswordHasher
from app.core.tokens import AccessTokenCodec
from app.db.database import Database
from app.db.models import User
from app.domain.errors import AuthenticationRequiredError
from app.repositories.application_repository import ApplicationRepository
from app.repositories.health_repository import HealthRepository
from app.repositories.job_repository import JobRepository
from app.repositories.user_repository import UserRepository
from app.services.application_service import ApplicationService
from app.services.auth_service import AuthService
from app.services.health_service import HealthService
from app.services.job_service import JobService


def get_database(request: Request) -> Database:
    database: Database = request.app.state.database
    return database


DatabaseDep = Annotated[Database, Depends(get_database)]


def get_db_session(database: DatabaseDep) -> Iterator[Session]:
    """Provide one session per request for application use cases and always close it."""
    with database.session() as session:
        yield session


DbSession = Annotated[Session, Depends(get_db_session)]


def get_health_service(database: DatabaseDep) -> HealthService:
    return HealthService(HealthRepository(database.probe_engine))


def get_password_hasher(request: Request) -> PasswordHasher:
    hasher: PasswordHasher = request.app.state.password_hasher
    return hasher


def get_token_codec(request: Request) -> AccessTokenCodec:
    codec: AccessTokenCodec = request.app.state.token_codec
    return codec


def get_auth_service(
    session: DbSession,
    passwords: Annotated[PasswordHasher, Depends(get_password_hasher)],
    tokens: Annotated[AccessTokenCodec, Depends(get_token_codec)],
) -> AuthService:
    return AuthService(UserRepository(session), session, passwords, tokens)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]

# Reads "Authorization: Bearer <token>". Missing or non-Bearer headers yield None, so the
# API answers 401 (not FastAPI's default 403) as the SRS requires.
bearer_scheme = HTTPBearer(
    auto_error=False,
    description="Access token returned by POST /api/auth/login.",
)


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    service: AuthServiceDep,
) -> User:
    """Authenticate the request; raises ``AuthenticationRequiredError`` (HTTP 401)."""
    if credentials is None:
        raise AuthenticationRequiredError
    return service.authenticate(credentials.credentials)


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_optional_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    service: AuthServiceDep,
) -> User | None:
    """Identify the user on public endpoints; a missing or unusable token means a guest.

    Public pages keep working when the browser still holds an expired token.
    """
    if credentials is None:
        return None
    try:
        return service.authenticate(credentials.credentials)
    except AuthenticationRequiredError:
        return None


OptionalUser = Annotated[User | None, Depends(get_optional_user)]


def get_job_service(session: DbSession) -> JobService:
    return JobService(JobRepository(session), session)


JobServiceDep = Annotated[JobService, Depends(get_job_service)]


def get_application_service(session: DbSession) -> ApplicationService:
    return ApplicationService(ApplicationRepository(session), JobRepository(session), session)


ApplicationServiceDep = Annotated[ApplicationService, Depends(get_application_service)]
