"""Health check HTTP route."""

from fastapi import APIRouter, Depends, Response, status

from app.api.dependencies import get_health_service
from app.api.schemas.health import HealthResponse
from app.services.health_service import HealthService

router = APIRouter(tags=["health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Application and database health check",
    responses={
        status.HTTP_200_OK: {"description": "Backend and PostgreSQL database are available."},
        status.HTTP_503_SERVICE_UNAVAILABLE: {
            "description": "Backend is reachable, but PostgreSQL is unavailable."
        },
    },
)
def get_health(
    response: Response,
    health_service: HealthService = Depends(get_health_service),
) -> HealthResponse:
    """Return application and database availability status."""
    result = health_service.check_health()
    if not result.is_healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    else:
        response.status_code = status.HTTP_200_OK

    return HealthResponse(
        status=result.status,
        service=result.service,
        database=result.database,
        timestamp=result.timestamp,
    )
