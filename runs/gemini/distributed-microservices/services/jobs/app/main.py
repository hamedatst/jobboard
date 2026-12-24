from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import Engine
from sqlalchemy.exc import DisconnectionError, InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as SQLAlchemyTimeoutError

from app.api.health import router as health_router
from app.api.jobs import router as jobs_router
from app.core.config import JobsSettings
from app.core.security import LocalTokenVerifier
from app.db.session import create_db_engine, create_session_factory
from app.events.outbox_relay import OutboxRelay
from app.events.publisher import BrokerConfig, JobEventPublisher
from app.repositories.health_repository import HealthRepository
from app.repositories.job_repository import JobRepository
from app.services.health_service import HealthService
from app.services.jobs_service import JobsService


def create_app(
    settings: JobsSettings | None = None,
    engine: Engine | None = None,
) -> FastAPI:
    resolved_settings = settings or JobsSettings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db_engine = engine or create_db_engine(resolved_settings)
        owns_engine = engine is None
        session_factory = create_session_factory(db_engine)
        broker_config = BrokerConfig(
            broker_url=resolved_settings.broker_url,
            exchange_name=resolved_settings.broker_exchange,
        )
        event_publisher = JobEventPublisher(broker_config)
        job_repository = JobRepository(session_factory)
        outbox_relay = OutboxRelay(
            job_repository=job_repository,
            publisher=event_publisher,
            poll_interval_seconds=resolved_settings.outbox_poll_interval_seconds,
        )

        app.state.settings = resolved_settings
        app.state.engine = db_engine
        app.state.session_factory = session_factory
        app.state.broker_config = broker_config
        app.state.event_publisher = event_publisher
        app.state.job_repository = job_repository
        app.state.outbox_relay = outbox_relay
        app.state.jobs_service = JobsService(
            job_repository=job_repository,
            on_outbox_enqueued=(
                outbox_relay.flush_now if resolved_settings.enable_outbox_relay else None
            ),
        )
        app.state.token_verifier = LocalTokenVerifier(
            secret=resolved_settings.jwt_secret,
            algorithm=resolved_settings.jwt_algorithm,
        )
        app.state.health_service = HealthService(
            service_name=resolved_settings.service_name,
            health_repository=HealthRepository(db_engine),
        )
        if resolved_settings.enable_outbox_relay:
            outbox_relay.start()
        try:
            yield
        finally:
            outbox_relay.stop()
            if owns_engine:
                db_engine.dispose()

    app = FastAPI(
        title="JobBoard Jobs Service",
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
    app.include_router(jobs_router)
    return app
