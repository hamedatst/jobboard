"""Service- and repository-level tests for the health use case."""

from collections.abc import Iterator

import pytest
from sqlalchemy import Engine, create_engine

from app.core.config import Settings
from app.db.database import Database
from app.repositories.health_repository import HealthRepository
from app.services.health_service import ComponentStatus, HealthService
from tests.support import FakeDatabaseAvailability


@pytest.fixture
def unreachable_database(unreachable_settings: Settings) -> Iterator[Database]:
    database = Database(
        unreachable_settings.database_url,
        unreachable_settings.database_connect_timeout_seconds,
    )
    yield database
    database.dispose()


@pytest.mark.parametrize(
    ("available", "expected"),
    [(True, ComponentStatus.OK), (False, ComponentStatus.UNAVAILABLE)],
)
def test_service_reports_database_status(available: bool, expected: ComponentStatus) -> None:
    report = HealthService(FakeDatabaseAvailability(available)).check()

    assert report.database is expected
    assert report.status is expected
    assert report.is_healthy is available


def test_repository_reports_unavailable_when_postgres_is_unreachable(
    unreachable_database: Database,
) -> None:
    repository = HealthRepository(unreachable_database.probe_engine)

    assert repository.is_database_available() is False


def test_repository_reports_available_when_query_succeeds() -> None:
    # Any SQLAlchemy engine can answer SELECT 1; in-memory SQLite needs no server.
    engine: Engine = create_engine("sqlite://")
    try:
        assert HealthRepository(engine).is_database_available() is True
    finally:
        engine.dispose()
