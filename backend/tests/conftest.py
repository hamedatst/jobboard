"""Shared pytest fixtures for backend unit and integration tests."""

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from app.core.config import Settings, get_settings
from app.db.base import Base
from app.db.session import create_db_engine
from app.main import create_app


@pytest.fixture
def test_settings() -> Settings:
    """Provide isolated test settings using an in-memory SQLite database."""
    return Settings(
        app_name="jobboard-backend-test",
        app_env="test",
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret_key="test-secret-key-at-least-32-characters-long",
        cors_origins="http://localhost:3000,http://localhost:5173",
    )


@pytest.fixture
def sqlite_engine() -> Generator[Engine, None, None]:
    """Provide an in-memory SQLite engine with schema initialized."""
    engine = create_db_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture
def api_client(test_settings: Settings) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient configured with isolated test settings."""
    get_settings.cache_clear()
    app = create_app(settings=test_settings)
    Base.metadata.create_all(app.state.engine)
    with TestClient(app) as client:
        yield client
    get_settings.cache_clear()
