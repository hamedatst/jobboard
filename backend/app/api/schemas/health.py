"""Health check response schema."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """JSON payload returned by GET /api/health."""

    status: Literal["ok", "degraded"]
    service: str
    database: Literal["available", "unavailable"]
    timestamp: datetime
