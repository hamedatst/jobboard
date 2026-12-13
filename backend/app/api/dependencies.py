"""FastAPI dependency providers wiring API routes to services and repositories."""

from collections.abc import Generator
from typing import Annotated, cast

from fastapi import Depends, Request
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.repositories.health_repository import HealthRepository
from app.services.health_service import HealthService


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
