"""Tests for GET /api/health, HealthService, and HealthRepository."""

from datetime import datetime
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app.api.dependencies import get_health_service
from app.main import create_app
from app.repositories.health_repository import HealthRepository
from app.services.health_service import HealthService


class StubHealthRepository(HealthRepository):
    """In-memory stub repository for controlling DB availability in tests."""

    def __init__(self, available: bool) -> None:
        self.available = available

    def is_database_available(self) -> bool:
        return self.available


def test_health_endpoint_returns_200_when_database_is_available() -> None:
    app = create_app()
    stub_repo = StubHealthRepository(available=True)
    app.dependency_overrides[get_health_service] = lambda: HealthService(
        health_repository=stub_repo,
        service_name="JobBoard API",
    )

    client = TestClient(app)
    response = client.get("/api/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "JobBoard API"
    assert payload["database"] == "connected"
    parsed_timestamp = datetime.fromisoformat(payload["timestamp"])
    assert parsed_timestamp.tzinfo is not None


def test_health_endpoint_returns_503_when_database_is_unavailable() -> None:
    app = create_app()
    stub_repo = StubHealthRepository(available=False)
    app.dependency_overrides[get_health_service] = lambda: HealthService(
        health_repository=stub_repo,
        service_name="JobBoard API",
    )

    client = TestClient(app)
    response = client.get("/api/health")

    assert response.status_code == 503
    payload = response.json()
    assert payload["status"] == "degraded"
    assert payload["service"] == "JobBoard API"
    assert payload["database"] == "unavailable"
    assert "password" not in response.text.lower()
    assert "postgresql://" not in response.text.lower()
    assert "traceback" not in response.text.lower()


def test_health_endpoint_recovers_after_database_becomes_available_again() -> None:
    app = create_app()
    stub_repo = StubHealthRepository(available=False)
    app.dependency_overrides[get_health_service] = lambda: HealthService(
        health_repository=stub_repo,
        service_name="JobBoard API",
    )

    client = TestClient(app)
    degraded_response = client.get("/api/health")
    assert degraded_response.status_code == 503
    assert degraded_response.json()["database"] == "unavailable"

    stub_repo.available = True
    recovered_response = client.get("/api/health")
    assert recovered_response.status_code == 200
    assert recovered_response.json()["status"] == "ok"
    assert recovered_response.json()["database"] == "connected"


def test_health_repository_returns_true_on_working_session() -> None:
    engine = create_engine("sqlite:///:memory:")
    factory = sessionmaker(bind=engine)
    with factory() as session:
        repo = HealthRepository(session=session)
        assert repo.is_database_available() is True
    engine.dispose()


def test_health_repository_returns_false_and_rolls_back_on_operational_error() -> None:
    mock_session = MagicMock(spec=Session)
    mock_session.execute.side_effect = OperationalError("SELECT 1", {}, Exception("db down"))

    repo = HealthRepository(session=mock_session)
    assert repo.is_database_available() is False
    mock_session.rollback.assert_called_once()
