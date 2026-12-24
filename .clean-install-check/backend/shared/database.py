"""Database connectivity shared by all modules.

Provides the declarative base and naming convention used for every table, a
timezone-aware timestamp column type, the engine factory, the request
dependencies that expose the engine and a session, and a connectivity probe.
Module persistence models live inside their own module.
"""

import logging
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import DateTime, Dialect, Engine, MetaData, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session
from sqlalchemy.types import TypeDecorator

from shared.config import DatabaseSettings

logger = logging.getLogger(__name__)

# Deterministic constraint names keep Alembic migrations stable and readable.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """Declarative base for the persistence models of all modules."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class UtcDateTime(TypeDecorator[datetime]):
    """``TIMESTAMP WITH TIME ZONE`` that always yields timezone-aware UTC values.

    API timestamps must carry timezone information; this guarantees it
    regardless of the database session time zone or driver.
    """

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("Naive datetimes are not accepted; use timezone-aware values.")
        return value.astimezone(UTC)

    def process_result_value(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:  # e.g. SQLite, which has no time zone support
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)


def create_database_engine(settings: DatabaseSettings) -> Engine:
    """Create the PostgreSQL engine.

    ``pool_pre_ping`` discards pooled connections that died during a database
    outage, so the application recovers automatically once PostgreSQL is back.
    ``connect_timeout`` bounds how long a request waits for an unreachable
    database before failing.
    """
    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        connect_args={"connect_timeout": settings.database_connect_timeout_seconds},
    )


def get_engine(request: Request) -> Engine:
    """FastAPI dependency returning the engine created at application startup."""
    engine: Engine = request.app.state.database_engine
    return engine


def get_session(engine: Annotated[Engine, Depends(get_engine)]) -> Iterator[Session]:
    """FastAPI dependency providing one session (unit of work) per request.

    Services commit explicitly; anything not committed is rolled back when the
    session closes at the end of the request.
    """
    with Session(engine, expire_on_commit=False) as session:
        yield session


def is_database_available(engine: Engine) -> bool:
    """Return whether the database accepts connections and answers a query."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        logger.warning("Database connectivity check failed: %s", type(error).__name__)
        return False
    return True
