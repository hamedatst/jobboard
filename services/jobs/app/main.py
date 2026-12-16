from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy import Engine

from app.api.health import router as health_router
from app.core.config import JobsSettings
from app.core.security import LocalTokenVerifier
from app.db.session import create_db_engine, create_session_factory
from app.events.publisher import BrokerConfig, JobEventPublisher
from app.repositories.health_repository import HealthRepository
from app.services.health_service import HealthService


def create_app(
    settings: JobsSettings | None = None,
    engine: Engine | None = None,
) -> FastAPI:
    resolved_settings = settings or JobsSettings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db_engine = engine or create_db_engine(resolved_settings)
        owns_engine = engine is None
        broker_config = BrokerConfig(
            broker_url=resolved_settings.broker_url,
            exchange_name=resolved_settings.broker_exchange,
        )
        app.state.settings = resolved_settings
        app.state.engine = db_engine
        app.state.session_factory = create_session_factory(db_engine)
        app.state.broker_config = broker_config
        app.state.event_publisher = JobEventPublisher(broker_config)
        app.state.token_verifier = LocalTokenVerifier(
            secret=resolved_settings.jwt_secret,
            algorithm=resolved_settings.jwt_algorithm,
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
        title="JobBoard Jobs Service",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.include_router(health_router)
    return app
