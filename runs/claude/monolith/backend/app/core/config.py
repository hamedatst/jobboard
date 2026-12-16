"""Application settings, supplied exclusively through environment variables."""

from functools import lru_cache

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_PSYCOPG_SCHEME = "postgresql+psycopg://"
_PLAIN_POSTGRES_SCHEMES = ("postgresql://", "postgres://")

# HS256 keys should be at least as long as the 256-bit hash output (RFC 7518, section 3.2).
JWT_SECRET_KEY_MIN_LENGTH = 32


class DatabaseSettings(BaseSettings):
    """Database configuration, which is all that schema migrations need.

    Values are read from environment variables (case-insensitive). For local development
    outside Docker, a ``backend/.env`` file is also honoured; it must never be committed.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        frozen=True,
    )

    database_url: str = Field(
        min_length=1,
        description="SQLAlchemy URL of the PostgreSQL database (env: DATABASE_URL).",
    )
    database_connect_timeout_seconds: int = Field(
        default=3,
        ge=1,
        le=60,
        description="Seconds to wait when opening a database connection "
        "(env: DATABASE_CONNECT_TIMEOUT_SECONDS).",
    )

    @field_validator("database_url")
    @classmethod
    def _require_postgresql_with_psycopg(cls, value: str) -> str:
        """Accept conventional PostgreSQL URLs and select the psycopg 3 driver."""
        for scheme in _PLAIN_POSTGRES_SCHEMES:
            if value.startswith(scheme):
                return _PSYCOPG_SCHEME + value.removeprefix(scheme)
        if not value.startswith(_PSYCOPG_SCHEME):
            raise ValueError("DATABASE_URL must be a PostgreSQL URL (postgresql://...).")
        return value


class Settings(DatabaseSettings):
    """Complete runtime configuration of the API."""

    jwt_secret_key: SecretStr = Field(
        min_length=JWT_SECRET_KEY_MIN_LENGTH,
        description="Secret used to sign access tokens with HS256 (env: JWT_SECRET_KEY).",
    )
    access_token_expire_minutes: int = Field(
        default=60,
        ge=5,
        le=1440,
        description="Lifetime of an access token in minutes (env: ACCESS_TOKEN_EXPIRE_MINUTES).",
    )


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings, loaded once from the environment."""
    return Settings()
