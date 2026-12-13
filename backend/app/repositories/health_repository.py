"""Data access repository for database health verification."""

import contextlib

from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session


class HealthRepository:
    """Performs low-level database connectivity probes."""

    def __init__(self, session: Session, engine: Engine | None = None) -> None:
        self._session = session
        self._engine = engine

    def is_database_available(self) -> bool:
        """Execute a lightweight query to verify live database connectivity."""
        try:
            self._session.execute(text("SELECT 1"))
            return True
        except SQLAlchemyError:
            with contextlib.suppress(SQLAlchemyError):
                self._session.rollback()
            if self._engine is not None and self._engine.dialect.name != "sqlite":
                self._engine.dispose()
            return False
