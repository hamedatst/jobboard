"""Tests for environment-based configuration (shared.config)."""

import pytest
from pydantic import ValidationError
from sqlalchemy.engine import make_url

from shared.config import Settings, get_settings


def test_database_url_is_built_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_HOST", "db")
    monkeypatch.setenv("POSTGRES_PORT", "5433")
    monkeypatch.setenv("POSTGRES_DB", "jobboard_test")
    monkeypatch.setenv("POSTGRES_USER", "tester")
    monkeypatch.setenv("POSTGRES_PASSWORD", "secret")

    url = get_settings().database_url

    assert url.drivername == "postgresql+psycopg"
    assert (url.host, url.port) == ("db", 5433)
    assert (url.database, url.username, url.password) == ("jobboard_test", "tester", "secret")


def test_defaults_apply_to_non_secret_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_PASSWORD", "secret")

    settings = get_settings()

    assert (settings.postgres_host, settings.postgres_port) == ("localhost", 5432)
    assert (settings.postgres_db, settings.postgres_user) == ("jobboard", "jobboard")
    assert settings.database_connect_timeout_seconds == 5


def test_special_characters_in_password_survive_url_rendering(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    password = "p@ss:w/rd%?#"
    monkeypatch.setenv("POSTGRES_PASSWORD", password)

    rendered = get_settings().database_url.render_as_string(hide_password=False)

    assert make_url(rendered).password == password


def test_password_is_required() -> None:
    with pytest.raises(ValidationError, match="postgres_password"):
        get_settings()


def test_password_is_not_revealed_in_representations(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_PASSWORD", "do-not-print-me")

    settings = get_settings()

    assert "do-not-print-me" not in repr(settings)
    assert "do-not-print-me" not in str(settings.database_url)


@pytest.mark.parametrize(
    ("variable", "value"),
    [
        ("POSTGRES_PORT", "0"),
        ("POSTGRES_PORT", "not-a-number"),
        ("DATABASE_CONNECT_TIMEOUT_SECONDS", "0"),
    ],
)
def test_invalid_values_are_rejected(
    monkeypatch: pytest.MonkeyPatch, variable: str, value: str
) -> None:
    monkeypatch.setenv("POSTGRES_PASSWORD", "secret")
    monkeypatch.setenv(variable, value)

    with pytest.raises(ValidationError):
        Settings()
