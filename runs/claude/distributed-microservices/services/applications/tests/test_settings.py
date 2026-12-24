import base64

import pytest
from pydantic import ValidationError
from sqlalchemy.engine import URL

from app.config import ConfigurationError, Settings
from app.main import create_app
from tests.conftest import PUBLIC_KEY, SIGNING_KEY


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


def test_public_key_is_loaded_from_base64() -> None:
    settings = Settings(events_enabled=False, db_password="x", jwt_public_key=PUBLIC_KEY)

    assert settings.verification_key() == SIGNING_KEY.public_key()


@pytest.mark.parametrize(
    "value",
    ["not base64!", base64.b64encode(b"too short").decode(), base64.b64encode(bytes(64)).decode()],
)
def test_malformed_public_key_is_rejected(value: str) -> None:
    with pytest.raises(ValidationError, match="JWT_PUBLIC_KEY"):
        Settings(events_enabled=False, db_password="x", jwt_public_key=value)


def test_application_refuses_to_start_without_public_key() -> None:
    settings = Settings(events_enabled=False, db_password="x")

    with pytest.raises(ConfigurationError, match="JWT_PUBLIC_KEY"):
        create_app(settings)


def test_validation_errors_never_contain_secret_values() -> None:
    with pytest.raises(ValidationError) as error:
        Settings(db_password="db-secret-value", jwt_public_key=PUBLIC_KEY)

    assert "RABBITMQ_PASSWORD" in str(error.value)
    assert "db-secret-value" not in str(error.value)
