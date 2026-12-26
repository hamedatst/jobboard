"""Shared SQLAlchemy engine, session lifecycle, and health check probe."""

from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from shared.config import Settings, get_settings


class Base(DeclarativeBase):
    """Shared SQLAlchemy declarative base for module-owned persistence models."""


type DbSession = Session


_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def create_db_engine(
    database_url: str | None = None,
    connect_timeout_seconds: int | None = None,
) -> Engine:
    """Create a SQLAlchemy engine configured for reliable reconnection."""
    settings: Settings = get_settings()
    url = database_url or settings.database_url
    timeout = connect_timeout_seconds or settings.db_connect_timeout_seconds

    engine_kwargs: dict[str, Any] = {
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }
    if url.startswith("postgresql"):
        engine_kwargs["connect_args"] = {"connect_timeout": timeout}

    return create_engine(url, **engine_kwargs)


def get_engine() -> Engine:
    """Return the process-wide SQLAlchemy engine, creating it lazily on first use."""
    global _engine
    if _engine is None:
        _engine = create_db_engine()
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Return the process-wide SQLAlchemy session factory."""
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(
            bind=get_engine(),
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
    return _session_factory


def dispose_active_engine() -> None:
    """Dispose pooled connections on the active engine so the next query reconnects cleanly."""
    if _engine is not None:
        _engine.dispose()


def reset_database_state() -> None:
    """Dispose the active engine and reset cached database state (used in shutdown/tests)."""
    global _engine, _session_factory
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _session_factory = None


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request and ensure cleanup."""
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()


def check_database_health(engine: Engine | None = None) -> bool:
    """Verify PostgreSQL connectivity via a lightweight query.

    Disposes pooled connections on failure so subsequent checks recover cleanly
    once the database becomes reachable again.
    """
    target_engine = engine or get_engine()
    try:
        with target_engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except (SQLAlchemyError, OSError):
        target_engine.dispose()
        return False
