"""Tests for environment-based configuration."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings


@pytest.mark.parametrize(
    "url",
    [
        "postgresql://user:pass@db:5432/jobboard",
        "postgres://user:pass@db:5432/jobboard",
        "postgresql+psycopg://user:pass@db:5432/jobboard",
    ],
)
def test_database_url_uses_psycopg_driver(url: str) -> None:
    settings = Settings(_env_file=None, database_url=url)

    assert settings.database_url == "postgresql+psycopg://user:pass@db:5432/jobboard"


@pytest.mark.parametrize("url", ["sqlite:///jobboard.db", "mysql://user:pass@db/jobboard", ""])
def test_non_postgresql_database_url_is_rejected(url: str) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, database_url=url)


def test_settings_are_read_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://env-user:env-pass@env-host/env-db")
    monkeypatch.setenv("DATABASE_CONNECT_TIMEOUT_SECONDS", "7")

    settings = Settings(_env_file=None)

    assert settings.database_url == "postgresql+psycopg://env-user:env-pass@env-host/env-db"
    assert settings.database_connect_timeout_seconds == 7


def test_database_url_is_required(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)

    with pytest.raises(ValidationError):
        Settings(_env_file=None)


@pytest.mark.parametrize("timeout", [0, 61])
def test_connect_timeout_must_be_reasonable(timeout: int) -> None:
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            database_url="postgresql://u:p@h/d",
            database_connect_timeout_seconds=timeout,
        )
