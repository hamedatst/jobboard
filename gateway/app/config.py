"""Gateway configuration, loaded from environment variables."""

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.routing import APPLICATIONS, IDENTITY, JOBS


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore", frozen=True)

    log_level: str = "INFO"
    identity_service_url: str = "http://identity:8000"
    jobs_service_url: str = "http://jobs:8000"
    applications_service_url: str = "http://applications:8000"
    upstream_timeout_seconds: float = Field(default=15.0, gt=0)
    health_timeout_seconds: float = Field(default=3.0, gt=0)

    def service_urls(self) -> dict[str, str]:
        return {
            IDENTITY: self.identity_service_url.rstrip("/"),
            JOBS: self.jobs_service_url.rstrip("/"),
            APPLICATIONS: self.applications_service_url.rstrip("/"),
        }
