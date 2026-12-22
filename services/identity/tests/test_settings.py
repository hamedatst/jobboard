import base64
from datetime import timedelta

import pytest
from pydantic import ValidationError
from sqlalchemy.engine import URL

from app.config import ConfigurationError, Settings
from app.main import create_app
from tests.conftest import PRIVATE_KEY, SIGNING_KEY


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
    assert url.host == "identity-db"
    assert "p%40ss%3A%2Fword" in url.render_as_string(hide_password=False)


def test_secrets_are_not_exposed_in_representations() -> None:
    settings = Settings(
        db_password="db-secret", rabbitmq_password="broker-secret", jwt_private_key=PRIVATE_KEY
    )

    assert "db-secret" not in repr(settings)
    assert PRIVATE_KEY not in repr(settings)
    assert "broker-secret" not in repr(settings.broker_connection())


def test_signing_key_is_loaded_from_base64() -> None:
    settings = Settings(events_enabled=False, db_password="x", jwt_private_key=PRIVATE_KEY)

    assert settings.signing_key().public_key() == SIGNING_KEY.public_key()
    assert settings.access_token_ttl == timedelta(minutes=60)


@pytest.mark.parametrize(
    "value",
    ["not base64!", base64.b64encode(b"too short").decode(), base64.b64encode(bytes(64)).decode()],
)
def test_malformed_signing_key_is_rejected(value: str) -> None:
    with pytest.raises(ValidationError, match="JWT_PRIVATE_KEY"):
        Settings(events_enabled=False, db_password="x", jwt_private_key=value)


def test_application_refuses_to_start_without_signing_key() -> None:
    settings = Settings(events_enabled=False, db_password="x")

    with pytest.raises(ConfigurationError, match="JWT_PRIVATE_KEY"):
        create_app(settings)


@pytest.mark.parametrize("minutes", [0, 24 * 60 + 1])
def test_access_token_lifetime_is_bounded(minutes: int) -> None:
    with pytest.raises(ValidationError):
        Settings(events_enabled=False, db_password="x", access_token_ttl_minutes=minutes)


def test_validation_errors_never_contain_secret_values() -> None:
    almost_a_key = PRIVATE_KEY[:-4] + "AAAA" + PRIVATE_KEY[-4:]  # copy-paste slip: wrong length

    with pytest.raises(ValidationError) as key_error:
        Settings(events_enabled=False, db_password="db-secret-value", jwt_private_key=almost_a_key)
    with pytest.raises(ValidationError) as model_error:
        Settings(db_password="db-secret-value", jwt_private_key=PRIVATE_KEY)

    for error in (key_error.value, model_error.value):
        message = str(error)
        assert almost_a_key[:12] not in message
        assert PRIVATE_KEY[-12:] not in message
        assert "db-secret-value" not in message
