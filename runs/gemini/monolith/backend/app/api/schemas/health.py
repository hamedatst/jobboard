"""Response schema for the health endpoint."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """JSON payload returned by GET /api/health."""

    status: Literal["ok", "degraded"]
    service: str
    database: Literal["connected", "unavailable"]
    timestamp: datetime
