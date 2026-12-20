"""Runtime configuration for the Applications service, loaded from environment variables."""

from __future__ import annotations

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL

from app.events.broker import BrokerConnectionSettings, ConsumerTopology
from app.events.contracts import CONSUMED_EVENT_TYPES


class Settings(BaseSettings):
    """Service settings.

    Secrets (database and broker passwords) have no defaults and must be supplied through
    the environment. ``DATABASE_URL`` may replace the individual ``DB_*`` settings; it is
    mainly used by automated tests.
    """

    model_config = SettingsConfigDict(extra="ignore", frozen=True)

    service_name: str = "applications"
    log_level: str = "INFO"

    database_url: SecretStr | None = None
    db_host: str = "applications-db"
    db_port: int = 5432
    db_name: str = "applications"
    db_user: str = "applications"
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
    events_queue: str = "applications.events"
    dead_letter_exchange: str = "applications.events.dlx"
    dead_letter_queue: str = "applications.events.dlq"
    consumer_prefetch_count: int = Field(default=10, ge=1)
    consumer_retry_delay_seconds: float = Field(default=5.0, gt=0)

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

    def consumer_topology(self) -> ConsumerTopology:
        return ConsumerTopology(
            exchange=self.events_exchange,
            queue=self.events_queue,
            routing_keys=CONSUMED_EVENT_TYPES,
            dead_letter_exchange=self.dead_letter_exchange,
            dead_letter_queue=self.dead_letter_queue,
        )
