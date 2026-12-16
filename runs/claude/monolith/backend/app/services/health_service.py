"""Application health use case."""

from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol


class ComponentStatus(StrEnum):
    OK = "ok"
    UNAVAILABLE = "unavailable"


@dataclass(frozen=True, slots=True)
class HealthReport:
    database: ComponentStatus

    @property
    def is_healthy(self) -> bool:
        return self.database is ComponentStatus.OK

    @property
    def status(self) -> ComponentStatus:
        return ComponentStatus.OK if self.is_healthy else ComponentStatus.UNAVAILABLE


class DatabaseAvailability(Protocol):
    def is_database_available(self) -> bool: ...


class HealthService:
    """Reports whether the backend and its required database are available."""

    def __init__(self, repository: DatabaseAvailability) -> None:
        self._repository = repository

    def check(self) -> HealthReport:
        database = (
            ComponentStatus.OK
            if self._repository.is_database_available()
            else ComponentStatus.UNAVAILABLE
        )
        return HealthReport(database=database)
