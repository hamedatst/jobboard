import httpx

from tests.conftest import gateway_with, running_client


def healthy_service(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json={"status": "ok", "service": request.url.host, "database": "ok"})


async def test_health_is_200_when_every_service_and_database_is_available() -> None:
    async with running_client(gateway_with(healthy_service)) as client:
        response = await client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "gateway": "ok",
        "services": [
            {"name": "identity", "status": "ok", "database": "ok"},
            {"name": "jobs", "status": "ok", "database": "ok"},
            {"name": "applications", "status": "ok", "database": "ok"},
        ],
    }


async def test_health_checks_each_service_internal_endpoint() -> None:
    paths: list[str] = []

    def upstream(request: httpx.Request) -> httpx.Response:
        paths.append(f"{request.url.host}{request.url.path}")
        return healthy_service(request)

    async with running_client(gateway_with(upstream)) as client:
        await client.get("/api/health")

    assert sorted(paths) == ["applications/health", "identity/health", "jobs/health"]


async def test_health_is_503_when_a_service_database_is_unavailable() -> None:
    def upstream(request: httpx.Request) -> httpx.Response:
        if request.url.host == "jobs":
            return httpx.Response(
                503, json={"status": "unavailable", "service": "jobs", "database": "unavailable"}
            )
        return healthy_service(request)

    async with running_client(gateway_with(upstream)) as client:
        response = await client.get("/api/health")

    body = response.json()
    assert response.status_code == 503
    assert body["status"] == "unavailable"
    assert {"name": "jobs", "status": "unavailable", "database": "unavailable"} in body["services"]


async def test_health_is_503_when_a_service_is_unreachable() -> None:
    def upstream(request: httpx.Request) -> httpx.Response:
        if request.url.host == "identity":
            raise httpx.ConnectError("refused", request=request)
        return healthy_service(request)

    async with running_client(gateway_with(upstream)) as client:
        response = await client.get("/api/health")

    assert response.status_code == 503
    assert {"name": "identity", "status": "unavailable", "database": "unknown"} in response.json()[
        "services"
    ]


async def test_unexpected_health_payload_counts_as_unavailable() -> None:
    def upstream(request: httpx.Request) -> httpx.Response:
        if request.url.host == "applications":
            return httpx.Response(200, text="<html>proxy error</html>")
        return healthy_service(request)

    async with running_client(gateway_with(upstream)) as client:
        response = await client.get("/api/health")

    assert response.status_code == 503
    assert {
        "name": "applications",
        "status": "unavailable",
        "database": "unknown",
    } in response.json()["services"]
