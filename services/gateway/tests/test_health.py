import httpx
from fastapi.testclient import TestClient

from app.core.config import GatewaySettings
from app.main import create_app


def _test_settings() -> GatewaySettings:
    return GatewaySettings(
        identity_service_url="http://identity.test",
        jobs_service_url="http://jobs.test",
        applications_service_url="http://applications.test",
    )


def test_health_returns_200_when_all_services_and_databases_are_healthy() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/health"
        return httpx.Response(200, json={"status": "ok", "database": "ok"})

    app = create_app(settings=_test_settings(), transport=httpx.MockTransport(handler))
    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "services": {
            "identity": {"status": "ok", "database": "ok"},
            "jobs": {"status": "ok", "database": "ok"},
            "applications": {"status": "ok", "database": "ok"},
        },
    }


def test_health_returns_503_when_any_service_database_is_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "jobs.test":
            return httpx.Response(503, json={"status": "degraded", "database": "unavailable"})
        return httpx.Response(200, json={"status": "ok", "database": "ok"})

    app = create_app(settings=_test_settings(), transport=httpx.MockTransport(handler))
    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["services"]["jobs"] == {"status": "degraded", "database": "unavailable"}
    assert body["services"]["identity"] == {"status": "ok", "database": "ok"}
    assert body["services"]["applications"] == {"status": "ok", "database": "ok"}


def test_health_returns_503_when_service_is_unreachable_and_recovers_to_200() -> None:
    is_outage = True

    def handler(request: httpx.Request) -> httpx.Response:
        if is_outage and request.url.host == "applications.test":
            raise httpx.ConnectError("Connection refused")
        return httpx.Response(200, json={"status": "ok", "database": "ok"})

    app = create_app(settings=_test_settings(), transport=httpx.MockTransport(handler))
    with TestClient(app) as client:
        during_outage = client.get("/api/health")
        assert during_outage.status_code == 503
        assert during_outage.json()["services"]["applications"] == {
            "status": "unavailable",
            "database": "unavailable",
        }

        is_outage = False
        after_recovery = client.get("/api/health")
        assert after_recovery.status_code == 200
        assert after_recovery.json()["status"] == "ok"
