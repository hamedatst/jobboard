from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import Engine
from sqlalchemy.exc import DisconnectionError, InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as SQLAlchemyTimeoutError

from app.api.applications import router as applications_router
from app.api.health import router as health_router
from app.core.config import ApplicationsSettings
from app.core.security import LocalTokenVerifier
from app.db.session import create_db_engine, create_session_factory
from app.events.consumer import BrokerConsumerConfig, JobEventConsumerWorker, JobEventProjector
from app.repositories.application_repository import ApplicationRepository
from app.repositories.health_repository import HealthRepository
from app.services.applications_service import ApplicationsService
from app.services.health_service import HealthService


def create_app(
    settings: ApplicationsSettings | None = None,
    engine: Engine | None = None,
) -> FastAPI:
    resolved_settings = settings or ApplicationsSettings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db_engine = engine or create_db_engine(resolved_settings)
        owns_engine = engine is None
        session_factory = create_session_factory(db_engine)
        broker_config = BrokerConsumerConfig(
            broker_url=resolved_settings.broker_url,
            exchange_name=resolved_settings.broker_exchange,
            queue_name=resolved_settings.broker_queue,
        )
        projector = JobEventProjector(session_factory)
        consumer_worker = JobEventConsumerWorker(
            config=broker_config,
            projector=projector,
            reconnect_delay_seconds=resolved_settings.consumer_reconnect_delay_seconds,
        )
        application_repository = ApplicationRepository(session_factory)

        app.state.settings = resolved_settings
        app.state.engine = db_engine
        app.state.session_factory = session_factory
        app.state.broker_config = broker_config
        app.state.event_projector = projector
        app.state.consumer_worker = consumer_worker
        app.state.application_repository = application_repository
        app.state.applications_service = ApplicationsService(
            application_repository=application_repository,
            projection_wait_attempts=resolved_settings.projection_wait_attempts,
            projection_wait_interval_seconds=resolved_settings.projection_wait_interval_seconds,
        )
        app.state.token_verifier = LocalTokenVerifier(
            secret=resolved_settings.jwt_secret,
            algorithm=resolved_settings.jwt_algorithm,
        )
        app.state.health_service = HealthService(
            service_name=resolved_settings.service_name,
            health_repository=HealthRepository(db_engine),
        )
        if resolved_settings.enable_event_consumer:
            consumer_worker.start()
        try:
            yield
        finally:
            consumer_worker.stop()
            if owns_engine:
                db_engine.dispose()

    app = FastAPI(
        title="JobBoard Applications Service",
        version="0.1.0",
        lifespan=lifespan,
    )

    def _handle_db_unavailable(request: Request, _exc: Exception) -> JSONResponse:
        if hasattr(request.app.state, "engine"):
            request.app.state.engine.dispose()
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": "Database temporarily unavailable. Please try again shortly."},
        )

    for exc_type in (
        OperationalError,
        InterfaceError,
        DisconnectionError,
        SQLAlchemyTimeoutError,
    ):
        app.add_exception_handler(exc_type, _handle_db_unavailable)

    app.include_router(health_router)
    app.include_router(applications_router)
    return app
