from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse

from app.services.health_aggregator import HealthAggregator

router = APIRouter()


@router.get("/api/health", tags=["health"])
async def get_health(request: Request) -> JSONResponse:
    aggregator: HealthAggregator = request.app.state.health_aggregator
    result = await aggregator.check_all(request.app.state.http_client)
    http_status = status.HTTP_200_OK if result.healthy else status.HTTP_503_SERVICE_UNAVAILABLE
    return JSONResponse(
        status_code=http_status,
        content={
            "status": result.status,
            "services": result.services,
        },
    )
