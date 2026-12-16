import httpx
import pytest

from gateway.main import SERVICES, app, upstream_client

pytestmark = pytest.mark.anyio


@pytest.fixture
def gateway(asgi_client):
    def with_upstream(handler):
        async def mock_client():
            async with httpx.AsyncClient(
                transport=httpx.MockTransport(handler)
            ) as client:
                yield client

        app.dependency_overrides[upstream_client] = mock_client
        return asgi_client(app)

    yield with_upstream
    app.dependency_overrides.clear()


@pytest.mark.parametrize("owner", SERVICES)
async def test_health_detects_database_outage_and_recovery(gateway, owner):
    visited = []
    down = True

    def upstream(request):
        assert request.url.path == "/internal/health"
        visited.append(request.url.host)
        return httpx.Response(503 if down and request.url.host == owner else 200)

    async with gateway(upstream) as client:
        for down, expected in [(False, 200), (True, 503), (False, 200)]:
            visited.clear()
            result = await client.get("/api/health")
            assert result.status_code == expected
            assert result.json()["status"] == (
                "ok" if expected == 200 else "unavailable"
            )
            assert result.headers["cache-control"] == "no-store"
            assert sorted(visited) == sorted(SERVICES)


@pytest.mark.parametrize("error", [httpx.ConnectError, httpx.ReadTimeout])
async def test_unreachable_service(gateway, error):
    def upstream(request):
        if request.url.host == "identity":
            raise error("private details")
        return httpx.Response(200)

    async with gateway(upstream) as client:
        for path in ("/api/health", "/api/auth/me"):
            result = await client.get(path)
            assert result.status_code == 503
            assert "private details" not in result.text


@pytest.mark.parametrize(
    ("method", "path", "owner"),
    [
        ("POST", "/api/auth/register", "identity"),
        ("POST", "/api/auth/login", "identity"),
        ("GET", "/api/auth/me", "identity"),
        ("GET", "/api/jobs", "jobs"),
        ("POST", "/api/jobs", "jobs"),
        ("GET", "/api/jobs/7", "jobs"),
        ("PATCH", "/api/jobs/7", "jobs"),
        ("GET", "/api/employer/jobs", "jobs"),
        ("GET", "/api/jobs/7/applications", "applications"),
        ("POST", "/api/jobs/7/applications", "applications"),
        ("GET", "/api/me/applications", "applications"),
        ("PATCH", "/api/applications/7/status", "applications"),
    ],
)
async def test_routes_forward_to_owner(gateway, method, path, owner):
    body = b'{"value":1}' if method in {"POST", "PATCH"} else b""
    query = "q=R%26D&page=2"

    def upstream(request):
        assert request.url.host == owner
        assert request.url.raw_path == f"{path}?{query}".encode()
        assert request.method == method
        assert request.headers["authorization"] == "Bearer example"
        assert request.content == body
        return httpx.Response(422, json={"detail": "upstream response"})

    async with gateway(upstream) as client:
        result = await client.request(
            method,
            f"{path}?{query}",
            content=body,
            headers={
                "Authorization": "Bearer example",
                "Content-Type": "application/json",
            },
        )
        assert result.status_code == 422
        assert result.json() == {"detail": "upstream response"}


async def test_internal_routes_are_private(gateway):
    def unexpected_call(request):
        pytest.fail(f"Unexpected upstream request to {request.url}")

    async with gateway(unexpected_call) as client:
        for path in (
            "/internal/health",
            "/api/internal/health",
            "/api/auth/internal/health",
        ):
            assert (await client.get(path)).status_code == 404
