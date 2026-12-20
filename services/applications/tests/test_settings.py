import pytest
from pydantic import ValidationError
from sqlalchemy.engine import URL

from app.config import Settings


def test_database_password_is_required() -> None:
    with pytest.raises(ValidationError, match="DB_PASSWORD"):
        Settings(events_enabled=False)


def test_broker_password_is_required_when_events_are_enabled() -> None:
    with pytest.raises(ValidationError, match="RABBITMQ_PASSWORD"):
        Settings(db_password="secret")


def test_database_url_escapes_special_characters_in_credentials() -> None:
    settings = Settings(db_password="p@ss:/word", rabbitmq_password="broker-secret")

    url = settings.sqlalchemy_url()

    assert isinstance(url, URL)
    assert url.password == "p@ss:/word"
    assert url.host == "applications-db"
    assert "p%40ss%3A%2Fword" in url.render_as_string(hide_password=False)


def test_secrets_are_not_exposed_in_representations() -> None:
    settings = Settings(db_password="db-secret", rabbitmq_password="broker-secret")

    assert "db-secret" not in repr(settings)
    assert "broker-secret" not in repr(settings.broker_connection())
