"""Database connectivity shared by all modules.

Provides the declarative base and naming convention used for every table, the
engine factory, the request dependency that exposes the engine, and a
connectivity probe. Module persistence models live inside their own module.
"""

import logging

from fastapi import Request
from sqlalchemy import Engine, MetaData, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase

from shared.config import Settings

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


def create_database_engine(settings: Settings) -> Engine:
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


def is_database_available(engine: Engine) -> bool:
    """Return whether the database accepts connections and answers a query."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        logger.warning("Database connectivity check failed: %s", type(error).__name__)
        return False
    return True
