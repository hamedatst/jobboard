from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse

from app.services.health_service import HealthService

router = APIRouter()


@router.get("/health", tags=["health"])
def get_health(request: Request) -> JSONResponse:
    health_service: HealthService = request.app.state.health_service
    result = health_service.check_health()
    http_status = status.HTTP_200_OK if result.healthy else status.HTTP_503_SERVICE_UNAVAILABLE
    return JSONResponse(
        status_code=http_status,
        content={
            "service": result.service,
            "status": result.status,
            "database": result.database,
        },
    )
