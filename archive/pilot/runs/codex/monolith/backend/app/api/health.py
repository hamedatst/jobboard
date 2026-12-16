from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from app.services.health import HealthStatus, get_health_status

router = APIRouter()


class HealthResponse(BaseModel):
    status: HealthStatus


@router.get("/health", responses={503: {"model": HealthResponse}})
def health(response: Response) -> HealthResponse:
    health_status = get_health_status()
    if health_status == "unavailable":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return HealthResponse(status=health_status)
