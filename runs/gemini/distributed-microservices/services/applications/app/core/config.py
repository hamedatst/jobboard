from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class ApplicationsSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "applications"
    service_port: int = 8003
    database_url: str = Field(..., description="PostgreSQL connection string for applications-db")
    broker_url: str = Field(..., description="AMQP connection string for the message broker")
    broker_exchange: str = "jobboard.events"
    broker_queue: str = "applications.job-events"
    jwt_secret: str = Field(..., min_length=16, description="Secret for local JWT verification")
    jwt_algorithm: str = "HS256"
    db_connect_timeout_seconds: int = 3
    enable_event_consumer: bool = True
    consumer_reconnect_delay_seconds: float = 2.0
    projection_wait_attempts: int = 8
    projection_wait_interval_seconds: float = 0.05
