from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy import Engine

from app.api.health import router as health_router
from app.core.config import IdentitySettings
from app.db.session import create_db_engine, create_session_factory
from app.events.broker import BrokerConfig
from app.repositories.health_repository import HealthRepository
from app.services.health_service import HealthService


def create_app(
    settings: IdentitySettings | None = None,
    engine: Engine | None = None,
) -> FastAPI:
    resolved_settings = settings or IdentitySettings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db_engine = engine or create_db_engine(resolved_settings)
        owns_engine = engine is None
        app.state.settings = resolved_settings
        app.state.engine = db_engine
        app.state.session_factory = create_session_factory(db_engine)
        app.state.broker_config = BrokerConfig(
            broker_url=resolved_settings.broker_url,
            exchange_name=resolved_settings.broker_exchange,
        )
        app.state.health_service = HealthService(
            service_name=resolved_settings.service_name,
            health_repository=HealthRepository(db_engine),
        )
        try:
            yield
        finally:
            if owns_engine:
                db_engine.dispose()

    app = FastAPI(
        title="JobBoard Identity Service",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.include_router(health_router)
    return app
