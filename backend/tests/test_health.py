"""Tests for GET /api/health and database health recovery behavior."""

from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError

from composition.app import create_app
from composition.health import get_database_health_checker
from shared.database import check_database_health


def test_health_returns_200_when_database_is_available() -> None:
    app = create_app()
    app.dependency_overrides[get_database_health_checker] = lambda: (lambda: True)

    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_health_returns_503_when_database_is_unavailable() -> None:
    app = create_app()
    app.dependency_overrides[get_database_health_checker] = lambda: (lambda: False)

    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 503
    body = response.json()
    assert body == {"status": "unhealthy", "database": "unavailable"}
    assert "password" not in response.text.lower()
    assert "traceback" not in response.text.lower()


def test_health_recovers_after_temporary_database_outage() -> None:
    db_available = {"value": False}
    app = create_app()
    app.dependency_overrides[get_database_health_checker] = lambda: (
        lambda: db_available["value"]
    )

    with TestClient(app) as client:
        down_response = client.get("/api/health")
        assert down_response.status_code == 503

        db_available["value"] = True
        recovered_response = client.get("/api/health")
        assert recovered_response.status_code == 200
        assert recovered_response.json() == {"status": "ok", "database": "ok"}


def test_check_database_health_succeeds_on_reachable_engine() -> None:
    engine = create_engine("sqlite+pysqlite:///:memory:")
    try:
        assert check_database_health(engine) is True
    finally:
        engine.dispose()


def test_check_database_health_disposes_pool_and_returns_false_on_error() -> None:
    failing_engine = MagicMock()
    failing_engine.connect.side_effect = OperationalError("SELECT 1", {}, Exception("db down"))

    assert check_database_health(failing_engine) is False
    failing_engine.dispose.assert_called_once()
