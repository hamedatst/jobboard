"""Health-check use case."""

from dataclasses import dataclass
from typing import Protocol


class DatabaseProbe(Protocol):
    async def is_available(self) -> bool: ...


@dataclass(frozen=True)
class HealthReport:
    service: str
    database_available: bool

    @property
    def healthy(self) -> bool:
        return self.database_available


class HealthService:
    def __init__(self, service_name: str, database: DatabaseProbe) -> None:
        self._service_name = service_name
        self._database = database

    async def check(self) -> HealthReport:
        return HealthReport(
            service=self._service_name,
            database_available=await self._database.is_available(),
        )
