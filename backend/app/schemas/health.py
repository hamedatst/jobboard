"""Health endpoint response contract."""

from pydantic import BaseModel

from app.services.health_service import ComponentStatus, HealthReport


class HealthResponse(BaseModel):
    status: ComponentStatus
    database: ComponentStatus

    @classmethod
    def from_report(cls, report: HealthReport) -> "HealthResponse":
        return cls(status=report.status, database=report.database)
