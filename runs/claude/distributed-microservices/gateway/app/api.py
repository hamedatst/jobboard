"""Gateway endpoints: aggregated health check and the catch-all API proxy."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse

from app.health import HealthAggregator
from app.proxy import ReverseProxy
from app.routing import resolve_service
from app.schemas import PlatformHealthResponse

router = APIRouter()

PROXIED_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]


def get_health_aggregator(request: Request) -> HealthAggregator:
    aggregator: HealthAggregator = request.app.state.health_aggregator
    return aggregator


def get_proxy(request: Request) -> ReverseProxy:
    proxy: ReverseProxy = request.app.state.proxy
    return proxy


@router.get(
    "/api/health",
    response_model=PlatformHealthResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": PlatformHealthResponse}},
)
async def health(
    response: Response,
    aggregator: Annotated[HealthAggregator, Depends(get_health_aggregator)],
) -> PlatformHealthResponse:
    platform = await aggregator.check()
    if not platform.healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return PlatformHealthResponse.from_health(platform)


@router.api_route("/api/{path:path}", methods=PROXIED_METHODS, include_in_schema=False)
async def proxy(request: Request, proxy: Annotated[ReverseProxy, Depends(get_proxy)]) -> Response:
    service = resolve_service(request.url.path)
    if service is None:
        return JSONResponse({"detail": "Not Found"}, status_code=status.HTTP_404_NOT_FOUND)
    return await proxy.forward(request, service)
