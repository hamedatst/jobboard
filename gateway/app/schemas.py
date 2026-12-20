"""Public response schema of ``GET /api/health``."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from app.health import ComponentStatus, DatabaseStatus, PlatformHealth


class ServiceHealthModel(BaseModel):
    name: str
    status: ComponentStatus
    database: DatabaseStatus


class PlatformHealthResponse(BaseModel):
    status: ComponentStatus
    gateway: Literal["ok"] = "ok"
    services: list[ServiceHealthModel]

    @classmethod
    def from_health(cls, health: PlatformHealth) -> PlatformHealthResponse:
        return cls(
            status="ok" if health.healthy else "unavailable",
            services=[
                ServiceHealthModel(name=s.name, status=s.status, database=s.database)
                for s in health.services
            ],
        )
