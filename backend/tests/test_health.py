"""Tests for GET /api/health (composition root)."""

import sqlite3

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

from app.main import create_app
from shared.database import get_engine
from tests.support import TEST_ACCESS_TOKEN_SECRET


class SwitchableConnector:
    """Opens SQLite connections, or fails like an unreachable database server."""

    def __init__(self) -> None:
        self.available = True

    def __call__(self) -> sqlite3.Connection:
        if not self.available:
            raise sqlite3.OperationalError("connection refused")
        return sqlite3.connect(":memory:")


@pytest.fixture
def connector() -> SwitchableConnector:
    return SwitchableConnector()


@pytest.fixture
def client(connector: SwitchableConnector) -> TestClient:
    # NullPool opens a new connection per check, so outages are observed immediately.
    engine = create_engine("sqlite://", creator=connector, poolclass=NullPool)
    app = create_app()
    app.dependency_overrides[get_engine] = lambda: engine
    return TestClient(app)


def test_health_returns_ok_when_database_is_available(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}
    assert response.headers["cache-control"] == "no-store"


def test_health_returns_503_when_database_is_unavailable(
    client: TestClient, connector: SwitchableConnector
) -> None:
    connector.available = False

    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "unavailable"}
    assert "refused" not in response.text


def test_health_recovers_after_database_outage(
    client: TestClient, connector: SwitchableConnector
) -> None:
    assert client.get("/api/health").status_code == 200

    connector.available = False
    assert client.get("/api/health").status_code == 503

    connector.available = True
    assert client.get("/api/health").status_code == 200


def test_health_uses_configured_postgres_engine_and_hides_connection_details(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Full startup wiring against a PostgreSQL address where nothing listens."""
    monkeypatch.setenv("POSTGRES_HOST", "127.0.0.1")
    monkeypatch.setenv("POSTGRES_PORT", "1")
    monkeypatch.setenv("POSTGRES_USER", "health_probe")
    monkeypatch.setenv("POSTGRES_PASSWORD", "very-secret-password")
    monkeypatch.setenv("DATABASE_CONNECT_TIMEOUT_SECONDS", "1")
    monkeypatch.setenv("ACCESS_TOKEN_SECRET", TEST_ACCESS_TOKEN_SECRET)

    with TestClient(create_app()) as client:
        response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "unavailable"}
    for sensitive in ("very-secret-password", "health_probe", "127.0.0.1"):
        assert sensitive not in response.text


def test_application_startup_requires_database_password(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ACCESS_TOKEN_SECRET", TEST_ACCESS_TOKEN_SECRET)

    with pytest.raises(ValueError, match="postgres_password"), TestClient(create_app()):
        pass


def test_application_startup_requires_access_token_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_PASSWORD", "test-database-password")

    with pytest.raises(ValueError, match="access_token_secret"), TestClient(create_app()):
        pass


def test_unknown_api_route_returns_json_404(client: TestClient) -> None:
    response = client.get("/api/does-not-exist")

    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/json")
