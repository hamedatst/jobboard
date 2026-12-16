import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import GatewaySettings
from app.main import create_app
from app.services.routing import resolve_upstream


@pytest.mark.parametrize(
    ("path", "expected_service"),
    [
        ("/api/auth/register", "identity"),
        ("/api/auth/login", "identity"),
        ("/api/auth/me", "identity"),
        ("/api/jobs", "jobs"),
        ("/api/jobs/123", "jobs"),
        ("/api/employer/jobs", "jobs"),
        ("/api/jobs/123/applications", "applications"),
        ("/api/me/applications", "applications"),
        ("/api/applications/456/status", "applications"),
        ("/api/unknown", None),
    ],
)
def test_resolve_upstream_matches_srs_routes(path: str, expected_service: str | None) -> None:
    settings = GatewaySettings()
    target = resolve_upstream(path, settings)
    if expected_service is None:
        assert target is None
    else:
        assert target is not None
        assert target.service_name == expected_service


def test_proxy_forwards_method_query_headers_and_body() -> None:
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["method"] = request.method
        captured["url"] = str(request.url)
        captured["authorization"] = request.headers.get("authorization")
        captured["body"] = request.content.decode("utf-8")
        return httpx.Response(201, json={"id": "app-1", "status": "Submitted"})

    app = create_app(
        settings=GatewaySettings(
            identity_service_url="http://identity.test",
            jobs_service_url="http://jobs.test",
            applications_service_url="http://applications.test",
        ),
        transport=httpx.MockTransport(handler),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/jobs/job-42/applications?source=web",
            headers={"Authorization": "Bearer test-token"},
            json={"cover_letter": "A detailed cover letter for this position."},
        )

    assert response.status_code == 201
    assert response.json() == {"id": "app-1", "status": "Submitted"}
    assert captured["method"] == "POST"
    assert captured["url"] == "http://applications.test/api/jobs/job-42/applications?source=web"
    assert captured["authorization"] == "Bearer test-token"


def test_proxy_returns_404_for_unknown_route() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("Upstream should not be called for unknown routes")

    app = create_app(transport=httpx.MockTransport(handler))
    with TestClient(app) as client:
        response = client.get("/api/nonexistent")

    assert response.status_code == 404
    assert response.json() == {"detail": "Endpoint not found"}


def test_proxy_returns_503_when_upstream_unreachable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused")

    app = create_app(transport=httpx.MockTransport(handler))
    with TestClient(app) as client:
        response = client.get("/api/jobs")

    assert response.status_code == 503
    assert response.json() == {"detail": "Upstream service temporarily unavailable"}
