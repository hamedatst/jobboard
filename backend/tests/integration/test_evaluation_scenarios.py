"""SRS evaluation scenarios through the HTTP API against a real PostgreSQL database.

- A "restart" disposes the application instance and builds a new one (new engine and pool).
- A "database outage" makes PostgreSQL refuse new connections to the test database
  (``ALLOW_CONNECTIONS false``) and terminates the existing ones, so the running application
  sees what it would see if the server went away; afterwards connections are allowed again.
  This needs a role that owns the test database and may connect to the ``postgres``
  maintenance database, as the Compose ``POSTGRES_USER`` does.
"""

from collections.abc import Iterator
from contextlib import ExitStack

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, create_engine, make_url, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from app.core.config import Settings
from app.main import create_app
from tests.scenarios import SCENARIOS, Scenario
from tests.support import fast_password_hasher

pytestmark = pytest.mark.integration


class PostgresStack:
    def __init__(self, settings: Settings, migrated_engine: Engine) -> None:
        self._settings = settings
        self._migrated_engine = migrated_engine
        url = make_url(settings.database_url)
        self._database_name = url.database or ""
        self._maintenance_engine = create_engine(
            url.set(database="postgres"), poolclass=NullPool, isolation_level="AUTOCOMMIT"
        )
        self._maintenance: Connection | None = None
        self._resources = ExitStack()
        self._client = self._start()

    def _start(self) -> TestClient:
        app = create_app(self._settings, password_hasher=fast_password_hasher())
        return self._resources.enter_context(TestClient(app))

    @property
    def client(self) -> TestClient:
        return self._client

    def restart_backend(self) -> None:
        self._resources.close()
        self._resources = ExitStack()
        self._client = self._start()

    def stop_database(self) -> None:
        self._maintenance = self._maintenance_engine.connect()
        self._allow_connections(allowed=False)
        self._maintenance.execute(
            text(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                "WHERE datname = :name AND usename = current_user AND pid <> pg_backend_pid()"
            ),
            {"name": self._database_name},
        )

    def start_database(self) -> None:
        if self._maintenance is None:
            return
        self._allow_connections(allowed=True)
        self._maintenance.close()
        self._maintenance = None
        # The fixtures' own pooled connections were terminated as well.
        self._migrated_engine.dispose()

    def _allow_connections(self, *, allowed: bool) -> None:
        assert self._maintenance is not None
        quoted = self._maintenance.dialect.identifier_preparer.quote(self._database_name)
        self._maintenance.execute(
            text(f"ALTER DATABASE {quoted} WITH ALLOW_CONNECTIONS {str(allowed).lower()}")
        )

    def close(self) -> None:
        self.start_database()
        self._resources.close()
        self._maintenance_engine.dispose()


@pytest.fixture
def stack(
    migrated_engine: Engine, db_session: Session, integration_settings: Settings
) -> Iterator[PostgresStack]:
    postgres = PostgresStack(integration_settings, migrated_engine)
    yield postgres
    postgres.close()


@pytest.mark.parametrize("scenario", SCENARIOS, ids=lambda scenario: scenario.__name__)
def test_evaluation_scenario(stack: PostgresStack, scenario: Scenario) -> None:
    scenario(stack)
