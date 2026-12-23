"""Runtime configuration for the Identity service, loaded from environment variables."""

from __future__ import annotations

from datetime import timedelta

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL

from app.events.broker import BrokerConnectionSettings
from app.security.keys import load_private_key


class ConfigurationError(RuntimeError):
    """A setting required to serve requests is missing."""


class Settings(BaseSettings):
    """Service settings.

    Secrets (database and broker passwords, the token signing key) have no defaults and must
    be supplied through the environment. ``DATABASE_URL`` may replace the individual ``DB_*``
    settings; it is mainly used by automated tests.
    """

    # hide_input_in_errors: a rejected value (e.g. a mistyped key or password) must never
    # appear in validation errors, which end up in the start-up logs.
    model_config = SettingsConfigDict(extra="ignore", frozen=True, hide_input_in_errors=True)

    service_name: str = "identity"
    log_level: str = "INFO"

    database_url: SecretStr | None = None
    db_host: str = "identity-db"
    db_port: int = 5432
    db_name: str = "identity"
    db_user: str = "identity"
    db_password: SecretStr | None = None
    db_connect_timeout_seconds: float = Field(default=5.0, gt=0)
    db_pool_size: int = Field(default=5, ge=1)
    health_check_timeout_seconds: float = Field(default=3.0, gt=0)

    events_enabled: bool = True
    rabbitmq_host: str = "broker"
    rabbitmq_port: int = 5672
    rabbitmq_user: str = "jobboard"
    rabbitmq_password: SecretStr | None = None
    rabbitmq_vhost: str = "/"
    events_exchange: str = "jobboard.events"
    outbox_poll_interval_seconds: float = Field(default=1.0, gt=0)
    outbox_batch_size: int = Field(default=100, ge=1, le=1000)
    # How long a request waits for its event to reach the broker (0 disables the wait).
    outbox_flush_timeout_seconds: float = Field(default=2.0, ge=0, le=30)

    # Access tokens: EdDSA (Ed25519) JWTs; see the README section "Access tokens".
    jwt_private_key: SecretStr | None = None
    jwt_issuer: str = "jobboard-identity"
    jwt_audience: str = "jobboard-api"
    access_token_ttl_minutes: int = Field(default=60, ge=1, le=24 * 60)

    @field_validator("jwt_private_key")
    @classmethod
    def _validate_private_key(cls, value: SecretStr | None) -> SecretStr | None:
        if value is not None:
            load_private_key(value.get_secret_value())
        return value

    @model_validator(mode="after")
    def _require_secrets(self) -> Settings:
        if self.database_url is None and self.db_password is None:
            raise ValueError("DB_PASSWORD (or DATABASE_URL) must be set")
        if self.events_enabled and self.rabbitmq_password is None:
            raise ValueError("RABBITMQ_PASSWORD must be set when EVENTS_ENABLED is true")
        return self

    def sqlalchemy_url(self) -> URL | str:
        """Return the database URL, escaping credentials safely."""
        if self.database_url is not None:
            return self.database_url.get_secret_value()
        password = self.db_password.get_secret_value() if self.db_password else None
        return URL.create(
            "postgresql+asyncpg",
            username=self.db_user,
            password=password,
            host=self.db_host,
            port=self.db_port,
            database=self.db_name,
        )

    def signing_key(self) -> Ed25519PrivateKey:
        if self.jwt_private_key is None:
            raise ConfigurationError("JWT_PRIVATE_KEY must be set (see .env.example)")
        return load_private_key(self.jwt_private_key.get_secret_value())

    @property
    def access_token_ttl(self) -> timedelta:
        return timedelta(minutes=self.access_token_ttl_minutes)

    def broker_connection(self) -> BrokerConnectionSettings:
        password = self.rabbitmq_password.get_secret_value() if self.rabbitmq_password else ""
        return BrokerConnectionSettings(
            host=self.rabbitmq_host,
            port=self.rabbitmq_port,
            user=self.rabbitmq_user,
            password=password,
            vhost=self.rabbitmq_vhost,
            connection_name=self.service_name,
        )
