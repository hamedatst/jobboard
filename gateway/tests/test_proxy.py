import json

import httpx

from tests.conftest import gateway_with, running_client


async def test_request_is_forwarded_unchanged_to_the_owning_service() -> None:
    received: list[httpx.Request] = []

    def upstream(request: httpx.Request) -> httpx.Response:
        received.append(request)
        return httpx.Response(201, json={"id": 1}, headers={"x-service": "applications"})

    async with running_client(gateway_with(upstream)) as client:
        response = await client.post(
            "/api/jobs/7/applications?source=web",
            json={"cover_letter": "Hello"},
            headers={"Authorization": "Bearer token-123"},
        )

    assert response.status_code == 201
    assert response.json() == {"id": 1}
    assert response.headers["x-service"] == "applications"
    forwarded = received[0]
    assert forwarded.method == "POST"
    assert forwarded.url.host == "applications"
    assert forwarded.url.raw_path == b"/api/jobs/7/applications?source=web"
    assert forwarded.headers["authorization"] == "Bearer token-123"
    assert json.loads(forwarded.content) == {"cover_letter": "Hello"}
    assert "x-forwarded-for" in forwarded.headers


async def test_hop_by_hop_headers_are_not_forwarded() -> None:
    received: list[httpx.Request] = []

    def upstream(request: httpx.Request) -> httpx.Response:
        received.append(request)
        return httpx.Response(200, json={"items": []})

    async with running_client(gateway_with(upstream)) as client:
        await client.get("/api/jobs", headers={"Proxy-Authorization": "secret", "TE": "trailers"})

    assert "proxy-authorization" not in received[0].headers
    assert "te" not in received[0].headers


async def test_upstream_errors_are_passed_through() -> None:
    def upstream(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, json={"detail": "Forbidden"})

    async with running_client(gateway_with(upstream)) as client:
        response = await client.patch("/api/jobs/3", json={"status": "Closed"})

    assert response.status_code == 403
    assert response.json() == {"detail": "Forbidden"}


async def test_redirects_to_internal_service_addresses_become_relative() -> None:
    def upstream(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/jobs/":
            return httpx.Response(307, headers={"location": "http://jobs:8000/api/jobs?page=2"})
        return httpx.Response(302, headers={"location": "https://example.org/elsewhere"})

    async with running_client(gateway_with(upstream)) as client:
        internal = await client.get("/api/jobs/")
        external = await client.get("/api/jobs/1")

    assert internal.status_code == 307
    assert internal.headers["location"] == "/api/jobs?page=2"
    assert external.headers["location"] == "https://example.org/elsewhere"


async def test_unknown_api_paths_return_404_without_calling_services() -> None:
    calls: list[httpx.Request] = []

    def upstream(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200)

    async with running_client(gateway_with(upstream)) as client:
        response = await client.get("/api/does-not-exist")

    assert response.status_code == 404
    assert calls == []


async def test_unreachable_service_returns_503_without_internal_details() -> None:
    def upstream(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused to jobs:8000", request=request)

    async with running_client(gateway_with(upstream)) as client:
        response = await client.get("/api/jobs")

    assert response.status_code == 503
    assert response.json() == {"detail": "The service is temporarily unavailable."}


async def test_slow_service_returns_504() -> None:
    def upstream(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    async with running_client(gateway_with(upstream)) as client:
        response = await client.get("/api/auth/me")

    assert response.status_code == 504


async def test_authentication_challenges_reach_the_client() -> None:
    received: list[httpx.Request] = []

    def upstream(request: httpx.Request) -> httpx.Response:
        received.append(request)
        return httpx.Response(
            401,
            json={"detail": "Authentication required: provide a valid access token."},
            headers={"WWW-Authenticate": "Bearer"},
        )

    async with running_client(gateway_with(upstream)) as client:
        response = await client.get("/api/auth/me", headers={"Authorization": "Bearer expired"})

    assert received[0].url.host == "identity"
    assert received[0].headers["authorization"] == "Bearer expired"
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
