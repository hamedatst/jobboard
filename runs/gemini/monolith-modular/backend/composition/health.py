"""Health endpoint exposed by the composition root."""

from collections.abc import Callable
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from shared.database import check_database_health

router = APIRouter(prefix="/api", tags=["health"])


class HealthResponse(BaseModel):
    """JSON payload returned by GET /api/health."""

    status: Literal["ok", "unhealthy"]
    database: Literal["ok", "unavailable"]


def get_database_health_checker() -> Callable[[], bool]:
    """Provide the database health check callable (overridable in tests)."""
    return check_database_health


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={
        status.HTTP_200_OK: {"description": "Backend and PostgreSQL database are available"},
        status.HTTP_503_SERVICE_UNAVAILABLE: {
            "description": "Backend is reachable, but PostgreSQL is unavailable"
        },
    },
)
def get_health(
    db_is_healthy: Annotated[Callable[[], bool], Depends(get_database_health_checker)],
) -> HealthResponse | JSONResponse:
    """Return 200 when backend and PostgreSQL are healthy, or 503 if DB is unreachable."""
    if db_is_healthy():
        return HealthResponse(status="ok", database="ok")

    payload = HealthResponse(status="unhealthy", database="unavailable")
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content=payload.model_dump(),
    )
