from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class JobsSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "jobs"
    service_port: int = 8002
    database_url: str = Field(..., description="PostgreSQL connection string for jobs-db")
    broker_url: str = Field(..., description="AMQP connection string for the message broker")
    broker_exchange: str = "jobboard.events"
    jwt_secret: str = Field(..., min_length=16, description="Secret for local JWT verification")
    jwt_algorithm: str = "HS256"
    db_connect_timeout_seconds: int = 3
    enable_outbox_relay: bool = True
    outbox_poll_interval_seconds: float = 2.0
