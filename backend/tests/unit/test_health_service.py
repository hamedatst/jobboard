"""Unit tests for HealthService business logic."""

from app.services.health_service import HealthService


class _StubHealthRepository:
    def __init__(self, available: bool) -> None:
        self._available = available

    def is_database_available(self) -> bool:
        return self._available


def test_health_service_reports_ok_when_database_available() -> None:
    service = HealthService(
        repository=_StubHealthRepository(available=True),
        service_name="jobboard-backend",
    )
    result = service.check_health()

    assert result.is_healthy is True
    assert result.status == "ok"
    assert result.database == "available"
    assert result.service == "jobboard-backend"
    assert result.timestamp.tzinfo is not None


def test_health_service_reports_degraded_when_database_unavailable() -> None:
    service = HealthService(
        repository=_StubHealthRepository(available=False),
        service_name="jobboard-backend",
    )
    result = service.check_health()

    assert result.is_healthy is False
    assert result.status == "degraded"
    assert result.database == "unavailable"
    assert result.service == "jobboard-backend"
    assert result.timestamp.tzinfo is not None
