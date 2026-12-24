"""Database connectivity probe used by the health check."""

import asyncio
import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

logger = logging.getLogger(__name__)


class DatabaseHealthRepository:
    def __init__(self, engine: AsyncEngine, timeout_seconds: float) -> None:
        self._engine = engine
        self._timeout = timeout_seconds

    async def is_available(self) -> bool:
        """Run ``SELECT 1``; any failure or timeout means the database is unavailable."""
        try:
            async with asyncio.timeout(self._timeout), self._engine.connect() as connection:
                await connection.execute(text("SELECT 1"))
        except Exception as exc:  # health checks must never raise
            logger.warning("Database health check failed: %s", type(exc).__name__)
            return False
        return True
