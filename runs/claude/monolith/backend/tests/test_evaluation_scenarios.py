"""SRS evaluation scenarios through the HTTP API, with in-memory stores standing in for PostgreSQL.

The same scenarios run against PostgreSQL in ``tests/integration`` and against the Docker
Compose stack in ``tests/e2e``. Here a "restart" builds a new application instance over the
same stores, and a "database outage" removes the stand-ins so that every request reaches the
configured (unreachable) PostgreSQL server through the real data access layer.
"""

from collections.abc import Callable, Iterator
from contextlib import ExitStack

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.scenarios import SCENARIOS, Scenario
from tests.support import FakeDatabaseAvailability, InMemoryApplicationStore, fast_password_hasher


class InMemoryStack:
    def __init__(self, app: FastAPI, settings: Settings) -> None:
        self._settings = settings
        self._stand_ins = dict(app.dependency_overrides)
        self._resources = ExitStack()
        self._app = app
        self._client = self._resources.enter_context(TestClient(app))

    @property
    def client(self) -> TestClient:
        return self._client

    def restart_backend(self) -> None:
        self._resources.close()
        self._app = create_app(self._settings, password_hasher=fast_password_hasher())
        self._app.dependency_overrides.update(self._stand_ins)
        self._client = self._resources.enter_context(TestClient(self._app))

    def stop_database(self) -> None:
        self._app.dependency_overrides.clear()

    def start_database(self) -> None:
        self._app.dependency_overrides.update(self._stand_ins)

    def close(self) -> None:
        self._resources.close()


@pytest.fixture
def stack(
    app: FastAPI,
    unreachable_settings: Settings,
    application_store: InMemoryApplicationStore,
    use_database_availability: Callable[[bool], FakeDatabaseAvailability],
) -> Iterator[InMemoryStack]:
    use_database_availability(True)
    in_memory = InMemoryStack(app, unreachable_settings)
    yield in_memory
    in_memory.close()


@pytest.mark.parametrize("scenario", SCENARIOS, ids=lambda scenario: scenario.__name__)
def test_evaluation_scenario(stack: InMemoryStack, scenario: Scenario) -> None:
    scenario(stack)
