"""Shared fixtures for backend tests."""

from collections.abc import Callable, Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies import get_health_service
from app.core.config import Settings
from app.main import create_app
from app.services.health_service import HealthService
from tests.support import UNREACHABLE_DATABASE_URL, FakeDatabaseAvailability


@pytest.fixture
def unreachable_settings() -> Settings:
    return Settings(
        _env_file=None,
        database_url=UNREACHABLE_DATABASE_URL,
        database_connect_timeout_seconds=1,
    )


@pytest.fixture
def app(unreachable_settings: Settings) -> FastAPI:
    return create_app(unreachable_settings)


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def use_database_availability(
    app: FastAPI,
) -> Iterator[Callable[[bool], FakeDatabaseAvailability]]:
    """Replace the real database check with a controllable fake."""

    def install(available: bool) -> FakeDatabaseAvailability:
        fake = FakeDatabaseAvailability(available)
        app.dependency_overrides[get_health_service] = lambda: HealthService(fake)
        return fake

    yield install
    app.dependency_overrides.clear()
