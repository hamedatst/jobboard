"""FastAPI dependency wiring for services and repositories."""

from fastapi import Depends
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.repositories.health_repository import HealthRepository
from app.services.health_service import HealthService


def get_health_service(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> HealthService:
    """Construct a HealthService backed by the request database session."""
    repository = HealthRepository(session=db)
    return HealthService(health_repository=repository, service_name=settings.app_name)
