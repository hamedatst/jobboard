from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError


class HealthRepository:
    """Data-access component responsible for probing the service's own database."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def is_database_available(self) -> bool:
        try:
            with self._engine.connect() as connection:
                connection.execute(text("SELECT 1"))
            return True
        except SQLAlchemyError:
            # Discard stale pooled connections so recovery is immediate when DB returns.
            self._engine.dispose()
            return False
