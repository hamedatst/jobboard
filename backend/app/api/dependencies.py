"""FastAPI dependencies that wire the API layer to services and repositories."""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.db.database import Database
from app.repositories.health_repository import HealthRepository
from app.services.health_service import HealthService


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
