"""Data access for database availability checks."""

import logging

from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError

logger = logging.getLogger(__name__)


class HealthRepository:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def is_database_available(self) -> bool:
        """Return whether PostgreSQL accepts a connection and answers a trivial query."""
        try:
            with self._engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except SQLAlchemyError as error:
            # Log only the exception type: driver messages may contain connection details.
            logger.warning("Database health check failed: %s", type(error).__name__)
            return False
        return True
