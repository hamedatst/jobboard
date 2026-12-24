"""Application settings read from environment variables.

Secrets (such as the database password) have no default value and must be
supplied through the environment, e.g. by Docker Compose from the ``.env`` file.
"""

from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class Settings(BaseSettings):
    """Runtime configuration of the backend process."""

    model_config = SettingsConfigDict(frozen=True, extra="ignore")

    postgres_host: str = "localhost"
    postgres_port: int = Field(default=5432, ge=1, le=65535)
    postgres_db: str = "jobboard"
    postgres_user: str = "jobboard"
    postgres_password: SecretStr
    database_connect_timeout_seconds: int = Field(default=5, ge=1, le=60)

    @property
    def database_url(self) -> URL:
        """SQLAlchemy URL for PostgreSQL via psycopg 3.

        Built from components so that special characters in credentials are
        escaped correctly.
        """
        return URL.create(
            drivername="postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings, loaded once from the environment."""
    return Settings()
