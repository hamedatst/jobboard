"""Internal health endpoint polled by the API gateway (not routed publicly)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.api.dependencies import get_health_service
from app.schemas.health import ServiceHealthResponse
from app.services.health import HealthService

router = APIRouter(tags=["health"])


@router.get(
    "/health",
    response_model=ServiceHealthResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ServiceHealthResponse}},
)
async def health(
    response: Response,
    service: Annotated[HealthService, Depends(get_health_service)],
) -> ServiceHealthResponse:
    report = await service.check()
    if not report.healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ServiceHealthResponse.from_report(report)
