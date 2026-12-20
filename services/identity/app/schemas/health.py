"""HTTP schema of the internal health endpoint."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from app.services.health import HealthReport

ComponentStatus = Literal["ok", "unavailable"]


class ServiceHealthResponse(BaseModel):
    status: ComponentStatus
    service: str
    database: ComponentStatus

    @classmethod
    def from_report(cls, report: HealthReport) -> ServiceHealthResponse:
        return cls(
            status="ok" if report.healthy else "unavailable",
            service=report.service,
            database="ok" if report.database_available else "unavailable",
        )
