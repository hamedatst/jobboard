import asyncio
from collections.abc import AsyncIterator
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, Request, Response
from fastapi.responses import JSONResponse

app = FastAPI(title="JobBoard gateway", openapi_url=None)
SERVICES = ("identity", "jobs", "applications")


async def upstream_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(timeout=4.0, trust_env=False) as client:
        yield client


Client = Annotated[httpx.AsyncClient, Depends(upstream_client)]


async def service_ready(client: httpx.AsyncClient, service: str) -> bool:
    try:
        response = await client.get(f"http://{service}:8000/internal/health")
        return response.status_code == 200
    except httpx.RequestError:
        return False


@app.get("/api/health")
async def health(client: Client) -> JSONResponse:
    results = await asyncio.gather(
        *(service_ready(client, service) for service in SERVICES)
    )
    available = all(results)
    return JSONResponse(
        {"status": "ok" if available else "unavailable"},
        status_code=200 if available else 503,
        headers={"Cache-Control": "no-store"},
    )


def forward_to(service: str):
    async def forward(request: Request, client: Client) -> Response:
        path = request.scope["raw_path"]
        if request.scope["query_string"]:
            path += b"?" + request.scope["query_string"]
        url = httpx.URL(f"http://{service}:8000").copy_with(raw_path=path)
        headers = {
            key: request.headers[key]
            for key in ("accept", "content-type", "authorization")
            if key in request.headers
        }
        try:
            upstream = await client.request(
                request.method, url, headers=headers, content=await request.body()
            )
        except httpx.RequestError:
            return JSONResponse({"detail": "Service unavailable"}, status_code=503)

        headers = {
            key: upstream.headers[key]
            for key in ("content-type", "cache-control", "www-authenticate", "location")
            if key in upstream.headers
        }
        return Response(
            upstream.content, status_code=upstream.status_code, headers=headers
        )

    return forward


# Only the public API is routable. Service probes stay inside the Compose network.
for path, owner, methods in [
    ("/api/auth/register", "identity", ["POST"]),
    ("/api/auth/login", "identity", ["POST"]),
    ("/api/auth/me", "identity", ["GET"]),
    ("/api/jobs", "jobs", ["GET", "POST"]),
    ("/api/jobs/{job_id}", "jobs", ["GET", "PATCH"]),
    ("/api/employer/jobs", "jobs", ["GET"]),
    ("/api/jobs/{job_id}/applications", "applications", ["GET", "POST"]),
    ("/api/me/applications", "applications", ["GET"]),
    ("/api/applications/{application_id}/status", "applications", ["PATCH"]),
]:
    app.add_api_route(path, forward_to(owner), methods=methods)
