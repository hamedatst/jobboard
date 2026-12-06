from enum import StrEnum

from app.data.database import can_query_database


class HealthStatus(StrEnum):
    OK = "ok"
    UNAVAILABLE = "unavailable"


def check_health() -> HealthStatus:
    return HealthStatus.OK if can_query_database() else HealthStatus.UNAVAILABLE
