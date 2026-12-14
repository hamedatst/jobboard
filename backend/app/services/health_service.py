"""Application service for health checking."""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from app.repositories.health_repository import HealthRepository


@dataclass(frozen=True, slots=True)
class HealthStatus:
    """Domain representation of application and database health."""

    is_healthy: bool
    status: Literal["ok", "degraded"]
    service: str
    database: Literal["connected", "unavailable"]
    timestamp: datetime


class HealthService:
    """Coordinates backend and database availability checks."""

    def __init__(self, health_repository: HealthRepository, service_name: str) -> None:
        self._health_repository = health_repository
        self._service_name = service_name

    def check_health(self) -> HealthStatus:
        """Check whether the application and required PostgreSQL database are available."""
        db_available = self._health_repository.is_database_available()
        return HealthStatus(
            is_healthy=db_available,
            status="ok" if db_available else "degraded",
            service=self._service_name,
            database="connected" if db_available else "unavailable",
            timestamp=datetime.now(UTC),
        )
