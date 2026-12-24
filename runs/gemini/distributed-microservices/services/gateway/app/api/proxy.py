import httpx
from fastapi import APIRouter, Request, Response, status
from fastapi.responses import JSONResponse

from app.core.config import GatewaySettings
from app.services.routing import resolve_upstream

router = APIRouter()

_FORWARDED_REQUEST_HEADERS = ("authorization", "content-type", "accept", "x-request-id")
_HOP_BY_HOP_HEADERS = frozenset(
    {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
        "content-length",
    }
)


@router.api_route(
    "/api/{path:path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    include_in_schema=False,
)
async def proxy_api_request(path: str, request: Request) -> Response:
    settings: GatewaySettings = request.app.state.settings
    normalized_subpath = path.rstrip("/")
    full_path = f"/api/{normalized_subpath}" if normalized_subpath else "/api"
    target = resolve_upstream(full_path, settings)

    if target is None:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Endpoint not found"},
        )

    upstream_url = f"{target.base_url}{full_path}"
    if request.url.query:
        upstream_url = f"{upstream_url}?{request.url.query}"

    headers = {
        key: value
        for key, value in request.headers.items()
        if key.lower() in _FORWARDED_REQUEST_HEADERS
    }
    body = await request.body()

    client: httpx.AsyncClient = request.app.state.http_client
    try:
        upstream_response = await client.request(
            method=request.method,
            url=upstream_url,
            headers=headers,
            content=body if body else None,
            timeout=settings.upstream_timeout_seconds,
        )
    except httpx.TimeoutException:
        return JSONResponse(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            content={"detail": "Upstream service timed out"},
        )
    except httpx.HTTPError:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": "Upstream service temporarily unavailable"},
        )

    response_headers = {
        key: value
        for key, value in upstream_response.headers.items()
        if key.lower() not in _HOP_BY_HOP_HEADERS
    }
    return Response(
        content=upstream_response.content,
        status_code=upstream_response.status_code,
        headers=response_headers,
    )
