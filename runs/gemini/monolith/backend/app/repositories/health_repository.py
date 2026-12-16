"""Data access repository for database health checks."""

import contextlib
import logging

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


class HealthRepository:
    """Performs low-level database connectivity checks."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def is_database_available(self) -> bool:
        """Execute a lightweight query to verify PostgreSQL connectivity."""
        try:
            self._session.execute(text("SELECT 1"))
            return True
        except SQLAlchemyError as exc:
            logger.warning("Database health check failed: %s", exc.__class__.__name__)
            with contextlib.suppress(SQLAlchemyError):
                self._session.rollback()
            return False
