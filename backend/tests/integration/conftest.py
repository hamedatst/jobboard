"""Fixtures for tests that need a real PostgreSQL database.

Set ``TEST_DATABASE_URL`` to a dedicated database whose name ends in ``_test``; the schema
is dropped and re-created by these tests. Without the variable, the tests are skipped.
"""

import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, create_engine, make_url, text
from sqlalchemy.orm import Session

from app.core.config import Settings
from tests.support import TEST_JWT_SECRET

BACKEND_DIR = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="session")
def integration_settings() -> Settings:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL is not set; PostgreSQL integration tests skipped.")
    database_name = make_url(url).database or ""
    if not database_name.endswith("_test"):
        pytest.fail("TEST_DATABASE_URL must point to a database whose name ends in '_test'.")
    return Settings(_env_file=None, database_url=url, jwt_secret_key=TEST_JWT_SECRET)


@pytest.fixture(scope="session")
def alembic_config(integration_settings: Settings) -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.attributes["database_url"] = integration_settings.database_url
    config.attributes["configure_logger"] = False
    return config


@pytest.fixture(scope="session")
def migrated_engine(alembic_config: Config, integration_settings: Settings) -> Iterator[Engine]:
    """Rebuild the schema from scratch with the real migrations."""
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")
    engine = create_engine(integration_settings.database_url)
    yield engine
    engine.dispose()


@pytest.fixture
def db_session(migrated_engine: Engine) -> Iterator[Session]:
    with Session(migrated_engine) as session:
        yield session
        session.rollback()
    with migrated_engine.begin() as connection:
        connection.execute(text("TRUNCATE applications, jobs, users RESTART IDENTITY CASCADE"))
