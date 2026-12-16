from typing import Literal

from app.data.database import schema_is_ready

HealthStatus = Literal["ok", "unavailable"]


def get_health_status() -> HealthStatus:
    return "ok" if schema_is_ready() else "unavailable"
