from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class IdentitySettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "identity"
    service_port: int = 8001
    database_url: str = Field(..., description="PostgreSQL connection string for identity-db")
    broker_url: str = Field(..., description="AMQP connection string for the message broker")
    broker_exchange: str = "jobboard.events"
    jwt_secret: str = Field(..., min_length=16, description="Signing secret for access tokens")
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60
    db_connect_timeout_seconds: int = 3
