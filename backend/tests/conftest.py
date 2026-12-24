"""Shared pytest fixtures for the backend test suite.

API tests run the real application against an in-memory SQLite database whose
schema is created by the Alembic migrations (no PostgreSQL server required).
"""

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.pool import StaticPool

from app.main import create_app
from shared.config import get_access_token_settings, get_database_settings
from shared.database import get_engine
from tests.support import (
    TEST_ACCESS_TOKEN_SECRET,
    TEST_DATABASE_PASSWORD,
    Accounts,
    ApplicationDesk,
    DatabaseFile,
    JobBoard,
    alembic_config,
)

SETTINGS_ENV_VARS = (
    "POSTGRES_HOST",
    "POSTGRES_PORT",
    "POSTGRES_DB",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "DATABASE_CONNECT_TIMEOUT_SECONDS",
    "ACCESS_TOKEN_SECRET",
    "ACCESS_TOKEN_EXPIRE_MINUTES",
)


def clear_settings_caches() -> None:
    get_database_settings.cache_clear()
    get_access_token_settings.cache_clear()


@pytest.fixture(autouse=True)
def isolated_settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Isolate every test from the developer's environment and cached settings."""
    for name in SETTINGS_ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    clear_settings_caches()
    yield
    clear_settings_caches()


@pytest.fixture
def configured_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """Provide the required secrets, as Docker Compose does from ``.env``."""
    monkeypatch.setenv("POSTGRES_PASSWORD", TEST_DATABASE_PASSWORD)
    monkeypatch.setenv("ACCESS_TOKEN_SECRET", TEST_ACCESS_TOKEN_SECRET)


def _enable_sqlite_foreign_keys(dbapi_connection: Any, _: Any) -> None:
    dbapi_connection.execute("PRAGMA foreign_keys=ON")


@pytest.fixture
def engine() -> Iterator[Engine]:
    """Fresh in-memory database, migrated to the latest revision."""
    engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,  # one shared connection, visible to the app's threads
        connect_args={"check_same_thread": False},
    )
    event.listen(engine, "connect", _enable_sqlite_foreign_keys)
    with engine.begin() as connection:
        command.upgrade(alembic_config(connection), "head")
    yield engine
    engine.dispose()


@pytest.fixture
def database_file(tmp_path: Path) -> Iterator[DatabaseFile]:
    """Migrated database file for restart and outage tests (see ``DatabaseFile``)."""
    database = DatabaseFile(tmp_path / "jobboard.db")
    database.migrate()
    yield database
    database.dispose()


@pytest.fixture
def app(engine: Engine, configured_environment: None) -> FastAPI:
    application = create_app()
    application.dependency_overrides[get_engine] = lambda: engine
    return application


@pytest.fixture
def client(app: FastAPI) -> TestClient:
    return TestClient(app)


@pytest.fixture
def accounts(client: TestClient) -> Accounts:
    return Accounts(client)


@pytest.fixture
def job_board(client: TestClient) -> JobBoard:
    return JobBoard(client)


@pytest.fixture
def application_desk(client: TestClient) -> ApplicationDesk:
    return ApplicationDesk(client)


@pytest.fixture
def employer(accounts: Accounts) -> dict[str, str]:
    """Bearer headers of a registered employer (employer@example.com)."""
    return accounts.auth_headers("employer@example.com", role="Employer")


@pytest.fixture
def other_employer(accounts: Accounts) -> dict[str, str]:
    """Bearer headers of a second employer (other-employer@example.com)."""
    return accounts.auth_headers("other-employer@example.com", role="Employer")


@pytest.fixture
def candidate(accounts: Accounts) -> dict[str, str]:
    """Bearer headers of a registered candidate (candidate@example.com)."""
    return accounts.auth_headers("candidate@example.com", role="Candidate")


@pytest.fixture
def other_candidate(accounts: Accounts) -> dict[str, str]:
    """Bearer headers of a second candidate (other-candidate@example.com)."""
    return accounts.auth_headers("other-candidate@example.com", role="Candidate")
