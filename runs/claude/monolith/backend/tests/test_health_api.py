"""API-level tests for GET /api/health."""

from collections.abc import Callable

from fastapi.testclient import TestClient

from tests.support import FakeDatabaseAvailability

UseAvailability = Callable[[bool], FakeDatabaseAvailability]


def test_health_returns_200_when_database_is_available(
    client: TestClient, use_database_availability: UseAvailability
) -> None:
    use_database_availability(True)

    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}
    assert response.headers["content-type"].startswith("application/json")
    assert response.headers["cache-control"] == "no-store"


def test_health_returns_503_when_database_is_unavailable(
    client: TestClient, use_database_availability: UseAvailability
) -> None:
    use_database_availability(False)

    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "unavailable"}


def test_health_is_evaluated_on_every_request_so_it_recovers(
    client: TestClient, use_database_availability: UseAvailability
) -> None:
    database = use_database_availability(False)
    assert client.get("/api/health").status_code == 503

    database.available = True

    assert client.get("/api/health").status_code == 200


def test_health_returns_503_without_leaking_details_when_postgres_is_unreachable(
    client: TestClient,
) -> None:
    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "unavailable"}
    for sensitive in ("not-a-real-secret", "127.0.0.1", "psycopg", "OperationalError"):
        assert sensitive not in response.text


def test_health_endpoint_is_documented_under_api_prefix(client: TestClient) -> None:
    response = client.get("/api/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]
    assert "/api/health" in paths
    assert set(paths["/api/health"]["get"]["responses"]) >= {"200", "503"}


def test_unknown_api_route_returns_404(client: TestClient) -> None:
    response = client.get("/api/does-not-exist")

    assert response.status_code == 404
