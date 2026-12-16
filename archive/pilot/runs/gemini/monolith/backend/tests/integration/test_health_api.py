"""Integration tests for GET /api/health, outage handling, recovery, and layering."""

import ast
from collections.abc import Generator
from datetime import datetime
from pathlib import Path
from typing import cast
from unittest.mock import MagicMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.api.dependencies import get_db_session


def test_health_returns_200_when_database_is_available(api_client: TestClient) -> None:
    response = api_client.get("/api/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "jobboard-backend-test"
    assert body["database"] == "available"
    parsed_ts = datetime.fromisoformat(body["timestamp"])
    assert parsed_ts.tzinfo is not None


def test_health_returns_503_when_database_unavailable_and_recovers(
    api_client: TestClient,
) -> None:
    # 1. Verify initial healthy state
    healthy_before = api_client.get("/api/health")
    assert healthy_before.status_code == 200

    # 2. Simulate database outage by raising SQLAlchemy OperationalError on query
    failing_session = MagicMock()
    failing_session.execute.side_effect = OperationalError(
        "SELECT 1", {}, Exception("connection refused: secret_password_never_leaked")
    )

    def _override_failing_session() -> Generator[MagicMock, None, None]:
        yield failing_session

    app = cast(FastAPI, api_client.app)
    app.dependency_overrides[get_db_session] = _override_failing_session
    try:
        outage_response = api_client.get("/api/health")
    finally:
        app.dependency_overrides.clear()

    assert outage_response.status_code == 503
    outage_body = outage_response.json()
    assert outage_body["status"] == "degraded"
    assert outage_body["database"] == "unavailable"
    assert "secret_password_never_leaked" not in outage_response.text
    assert "OperationalError" not in outage_response.text

    # 3. Verify automatic recovery without restarting the FastAPI application
    recovered_response = api_client.get("/api/health")
    assert recovered_response.status_code == 200
    assert recovered_response.json()["status"] == "ok"
    assert recovered_response.json()["database"] == "available"


def test_health_cors_headers_allow_configured_frontend_origin(api_client: TestClient) -> None:
    response = api_client.get(
        "/api/health",
        headers={"Origin": "http://localhost:3000"},
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_api_routes_do_not_directly_import_sqlalchemy() -> None:
    routes_dir = Path(__file__).resolve().parents[2] / "app" / "api" / "routes"
    for route_file in routes_dir.glob("*.py"):
        tree = ast.parse(route_file.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not alias.name.startswith("sqlalchemy")
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert not node.module.startswith("sqlalchemy")
