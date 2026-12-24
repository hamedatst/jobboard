"""Application settings read from environment variables.

Secrets (the database password and the access-token signing key) have no
default value and must be supplied through the environment, e.g. by Docker
Compose from the ``.env`` file.
"""

from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class DatabaseSettings(BaseSettings):
    """PostgreSQL connection settings (``POSTGRES_*`` variables)."""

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


class AccessTokenSettings(BaseSettings):
    """Signing key and lifetime of the access tokens (``ACCESS_TOKEN_*`` variables)."""

    model_config = SettingsConfigDict(frozen=True, extra="ignore")

    # HMAC-SHA256 key: at least 32 characters (256 bits for random ASCII keys).
    access_token_secret: SecretStr = Field(min_length=32)
    access_token_expire_minutes: int = Field(default=60, ge=1, le=1440)


@lru_cache
def get_database_settings() -> DatabaseSettings:
    """Return the database settings, loaded once from the environment."""
    return DatabaseSettings()


@lru_cache
def get_access_token_settings() -> AccessTokenSettings:
    """Return the access-token settings, loaded once from the environment."""
    return AccessTokenSettings()
