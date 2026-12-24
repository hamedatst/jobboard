from pydantic_settings import BaseSettings, SettingsConfigDict


class GatewaySettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    identity_service_url: str = "http://identity:8001"
    jobs_service_url: str = "http://jobs:8002"
    applications_service_url: str = "http://applications:8003"
    cors_origins: str = "http://localhost:3000,http://localhost:5173"
    upstream_timeout_seconds: float = 10.0
    health_timeout_seconds: float = 3.0

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
