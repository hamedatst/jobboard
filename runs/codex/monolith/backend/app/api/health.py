from fastapi import APIRouter, Response, status

from app.services.health import HealthStatus, check_health

router = APIRouter()


@router.get("/health")
def health(response: Response) -> dict[str, HealthStatus]:
    result = check_health()
    response.headers["Cache-Control"] = "no-store"
    if result is HealthStatus.UNAVAILABLE:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": result}
