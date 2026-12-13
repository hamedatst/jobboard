"""Tests for environment-based configuration."""

import pytest
from pydantic import ValidationError

from app.core.config import DatabaseSettings, Settings
from tests.support import TEST_JWT_SECRET

DATABASE_URL = "postgresql://u:p@h/d"


@pytest.mark.parametrize(
    "url",
    [
        "postgresql://user:pass@db:5432/jobboard",
        "postgres://user:pass@db:5432/jobboard",
        "postgresql+psycopg://user:pass@db:5432/jobboard",
    ],
)
def test_database_url_uses_psycopg_driver(url: str) -> None:
    settings = DatabaseSettings(_env_file=None, database_url=url)

    assert settings.database_url == "postgresql+psycopg://user:pass@db:5432/jobboard"


@pytest.mark.parametrize("url", ["sqlite:///jobboard.db", "mysql://user:pass@db/jobboard", ""])
def test_non_postgresql_database_url_is_rejected(url: str) -> None:
    with pytest.raises(ValidationError):
        DatabaseSettings(_env_file=None, database_url=url)


def test_settings_are_read_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://env-user:env-pass@env-host/env-db")
    monkeypatch.setenv("DATABASE_CONNECT_TIMEOUT_SECONDS", "7")
    monkeypatch.setenv("JWT_SECRET_KEY", TEST_JWT_SECRET)
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15")

    settings = Settings(_env_file=None)

    assert settings.database_url == "postgresql+psycopg://env-user:env-pass@env-host/env-db"
    assert settings.database_connect_timeout_seconds == 7
    assert settings.jwt_secret_key.get_secret_value() == TEST_JWT_SECRET
    assert settings.access_token_expire_minutes == 15


def test_database_url_is_required(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)

    with pytest.raises(ValidationError):
        DatabaseSettings(_env_file=None)


@pytest.mark.parametrize("timeout", [0, 61])
def test_connect_timeout_must_be_reasonable(timeout: int) -> None:
    with pytest.raises(ValidationError):
        DatabaseSettings(
            _env_file=None,
            database_url=DATABASE_URL,
            database_connect_timeout_seconds=timeout,
        )


def test_jwt_secret_key_is_required(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)

    with pytest.raises(ValidationError):
        Settings(_env_file=None, database_url=DATABASE_URL)


def test_short_jwt_secret_key_is_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, database_url=DATABASE_URL, jwt_secret_key="x" * 31)


def test_jwt_secret_key_is_masked_in_representations() -> None:
    settings = Settings(_env_file=None, database_url=DATABASE_URL, jwt_secret_key=TEST_JWT_SECRET)

    assert TEST_JWT_SECRET not in repr(settings)
    assert TEST_JWT_SECRET not in str(settings.model_dump())


def test_access_tokens_expire_after_one_hour_by_default() -> None:
    settings = Settings(_env_file=None, database_url=DATABASE_URL, jwt_secret_key=TEST_JWT_SECRET)

    assert settings.access_token_expire_minutes == 60


@pytest.mark.parametrize("minutes", [4, 1441])
def test_access_token_lifetime_must_be_reasonable(minutes: int) -> None:
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            database_url=DATABASE_URL,
            jwt_secret_key=TEST_JWT_SECRET,
            access_token_expire_minutes=minutes,
        )


def test_migrations_need_only_database_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", DATABASE_URL)
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)

    assert DatabaseSettings(_env_file=None).database_url == "postgresql+psycopg://u:p@h/d"
