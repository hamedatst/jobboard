"""Unit tests for environment-driven configuration."""

from typing import Any

import pytest
from pydantic import ValidationError

from app.core.config import Settings, resolve_database_url_from_env


def _make_settings(**overrides: Any) -> Settings:
    params: dict[str, Any] = {"_env_file": None, **overrides}
    return Settings(**params)


def test_settings_uses_explicit_database_url() -> None:
    settings = _make_settings(
        database_url="postgresql+psycopg://user:pass@db:5432/jobboard",
        jwt_secret_key="a-sufficiently-long-secret-key",
    )
    assert settings.resolved_database_url == "postgresql+psycopg://user:pass@db:5432/jobboard"


def test_settings_builds_database_url_from_postgres_components() -> None:
    settings = _make_settings(
        database_url="",
        postgres_host="db",
        postgres_port=5433,
        postgres_db="jobboard_db",
        postgres_user="jobboard_user",
        postgres_password="p@ss:word/1",
        jwt_secret_key="a-sufficiently-long-secret-key",
    )
    assert (
        settings.resolved_database_url
        == "postgresql+psycopg://jobboard_user:p%40ss%3Aword%2F1@db:5433/jobboard_db"
    )


def test_settings_rejects_missing_jwt_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    with pytest.raises(ValidationError):
        _make_settings(database_url="sqlite+pysqlite:///:memory:")


def test_settings_rejects_incomplete_database_config(monkeypatch: pytest.MonkeyPatch) -> None:
    for var in ("DATABASE_URL", "POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_DB"):
        monkeypatch.delenv(var, raising=False)
    with pytest.raises(ValidationError, match="Database configuration is incomplete"):
        _make_settings(jwt_secret_key="a-sufficiently-long-secret-key")


def test_cors_origin_list_supports_csv_and_json() -> None:
    csv_settings = _make_settings(
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret_key="a-sufficiently-long-secret-key",
        cors_origins="http://localhost:3000, http://127.0.0.1:3000 ",
    )
    assert csv_settings.cors_origin_list == [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    json_settings = _make_settings(
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret_key="a-sufficiently-long-secret-key",
        cors_origins='["http://localhost:3000", "http://localhost:5173"]',
    )
    assert json_settings.cors_origin_list == [
        "http://localhost:3000",
        "http://localhost:5173",
    ]


def test_resolve_database_url_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@db:5432/app")
    assert resolve_database_url_from_env() == "postgresql+psycopg://u:p@db:5432/app"
