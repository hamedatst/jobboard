"""FastAPI dependency providers wiring the API layer to the service layer."""

from fastapi import Request

from app.config import Settings
from app.repositories.database_health import DatabaseHealthRepository
from app.services.health import HealthService


def get_health_service(request: Request) -> HealthService:
    settings: Settings = request.app.state.settings
    probe = DatabaseHealthRepository(
        request.app.state.engine, timeout_seconds=settings.health_check_timeout_seconds
    )
    return HealthService(settings.service_name, probe)
