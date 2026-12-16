"""Health check API route."""

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse

from app.api.dependencies import HealthServiceDep
from app.api.schemas.health import HealthResponse

router = APIRouter(tags=["health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={
        status.HTTP_200_OK: {
            "model": HealthResponse,
            "description": "Backend and PostgreSQL database are available.",
        },
        status.HTTP_503_SERVICE_UNAVAILABLE: {
            "model": HealthResponse,
            "description": "Backend is reachable, but PostgreSQL is unavailable.",
        },
    },
    summary="Application health check",
)
def get_health(health_service: HealthServiceDep) -> HealthResponse | JSONResponse:
    """Return service and database availability status."""
    result = health_service.check_health()
    payload = HealthResponse(
        status=result.status,
        service=result.service,
        database=result.database,
        timestamp=result.timestamp,
    )
    if not result.is_healthy:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload.model_dump(mode="json"),
        )
    return payload
