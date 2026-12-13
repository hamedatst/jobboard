"""Service layer for application and database health verification."""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal, Protocol


class HealthRepositoryProtocol(Protocol):
    """Contract required by HealthService from the data access layer."""

    def is_database_available(self) -> bool:
        """Return True when the database responds to a connectivity probe."""
        ...


@dataclass(frozen=True, slots=True)
class HealthCheckResult:
    """Domain result returned by HealthService."""

    status: Literal["ok", "degraded"]
    service: str
    database: Literal["available", "unavailable"]
    is_healthy: bool
    timestamp: datetime


class HealthService:
    """Evaluates application readiness and database availability."""

    def __init__(self, repository: HealthRepositoryProtocol, service_name: str) -> None:
        self._repository = repository
        self._service_name = service_name

    def check_health(self) -> HealthCheckResult:
        """Check whether the application and required PostgreSQL database are available."""
        database_available = self._repository.is_database_available()
        timestamp = datetime.now(UTC)
        if database_available:
            return HealthCheckResult(
                status="ok",
                service=self._service_name,
                database="available",
                is_healthy=True,
                timestamp=timestamp,
            )
        return HealthCheckResult(
            status="degraded",
            service=self._service_name,
            database="unavailable",
            is_healthy=False,
            timestamp=timestamp,
        )
