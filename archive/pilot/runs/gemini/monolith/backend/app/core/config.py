"""Environment-driven configuration for the JobBoard backend."""

import json
from functools import lru_cache
from typing import Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


def _build_postgres_url(
    user: str | None,
    password: str | None,
    host: str | None,
    port: int,
    database: str | None,
) -> str:
    """Assemble a PostgreSQL SQLAlchemy URL from discrete environment variables."""
    missing = [
        name
        for name, value in (
            ("POSTGRES_USER", user),
            ("POSTGRES_PASSWORD", password),
            ("POSTGRES_HOST", host),
            ("POSTGRES_DB", database),
        )
        if not value
    ]
    if missing:
        joined = ", ".join(missing)
        raise ValueError(
            f"Database configuration is incomplete. Provide DATABASE_URL or set: {joined}."
        )
    url = URL.create(
        drivername="postgresql+psycopg",
        username=user,
        password=password,
        host=host,
        port=port,
        database=database,
    )
    return url.render_as_string(hide_password=False)


class DatabaseSettings(BaseSettings):
    """Database connection settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str | None = None
    postgres_host: str | None = "localhost"
    postgres_port: int = Field(default=5432, ge=1, le=65535)
    postgres_db: str | None = None
    postgres_user: str | None = None
    postgres_password: str | None = None
    db_connect_timeout_seconds: int = Field(default=3, ge=1, le=30)

    @model_validator(mode="after")
    def validate_database_configuration(self) -> Self:
        """Ensure either DATABASE_URL or full POSTGRES_* settings are provided."""
        _ = self.resolved_database_url
        return self

    @property
    def resolved_database_url(self) -> str:
        """Return explicit DATABASE_URL or build one from POSTGRES_* settings."""
        if self.database_url and self.database_url.strip():
            return self.database_url.strip()
        return _build_postgres_url(
            user=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


class Settings(DatabaseSettings):
    """Full application runtime settings loaded from environment variables."""

    app_name: str = "jobboard-backend"
    app_env: str = "local"

    jwt_secret_key: str = Field(..., min_length=16)
    access_token_expire_minutes: int = Field(default=60, ge=1, le=10080)
    cors_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:5173,http://127.0.0.1:5173"
    )

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse comma-separated or JSON-array CORS origins."""
        raw = self.cors_origins.strip()
        if not raw:
            return []
        if raw.startswith("["):
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(item).strip() for item in parsed if str(item).strip()]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]


def resolve_database_url_from_env() -> str:
    """Resolve the database URL from environment variables for CLI tools like Alembic."""
    return DatabaseSettings().resolved_database_url


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached runtime settings loaded from environment variables."""
    return Settings()  # type: ignore[call-arg]
