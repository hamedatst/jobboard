from dataclasses import dataclass

from app.repositories.health_repository import HealthRepository


@dataclass(frozen=True)
class ServiceHealthStatus:
    service: str
    healthy: bool
    status: str
    database: str


class HealthService:
    """Use-case layer evaluating service readiness against its owned database."""

    def __init__(self, service_name: str, health_repository: HealthRepository) -> None:
        self._service_name = service_name
        self._health_repository = health_repository

    def check_health(self) -> ServiceHealthStatus:
        db_ok = self._health_repository.is_database_available()
        return ServiceHealthStatus(
            service=self._service_name,
            healthy=db_ok,
            status="ok" if db_ok else "degraded",
            database="ok" if db_ok else "unavailable",
        )
