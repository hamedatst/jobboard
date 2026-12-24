"""Health endpoint reporting backend and database availability."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel
from sqlalchemy import Engine

from shared.database import get_engine, is_database_available

router = APIRouter(tags=["health"])

ComponentStatus = Literal["ok", "unavailable"]


class HealthResponse(BaseModel):
    """Overall service status and the status of the database dependency."""

    status: ComponentStatus
    database: ComponentStatus


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": HealthResponse}},
    summary="Application health check",
)
def read_health(
    response: Response,
    engine: Annotated[Engine, Depends(get_engine)],
) -> HealthResponse:
    """Return 200 when the database is reachable, otherwise 503."""
    response.headers["Cache-Control"] = "no-store"
    if is_database_available(engine):
        return HealthResponse(status="ok", database="ok")
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return HealthResponse(status="unavailable", database="unavailable")
