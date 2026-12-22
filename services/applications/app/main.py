"""Applications service application factory.

Run with ``uvicorn app.main:create_app --factory``.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.errors import install_error_handlers
from app.api.health import router as health_router
from app.config import Settings
from app.db.session import create_engine, create_session_factory
from app.events.consumer import RabbitMQEventConsumer
from app.events.handlers import build_handlers
from app.events.processor import EventProcessor
from app.security.tokens import AccessTokenVerifier
from app.workers import BackgroundWorkers


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )

    token_verifier = AccessTokenVerifier(
        settings.verification_key(), issuer=settings.jwt_issuer, audience=settings.jwt_audience
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(settings)
        session_factory = create_session_factory(engine)
        app.state.settings = settings
        app.state.engine = engine
        app.state.session_factory = session_factory
        app.state.token_verifier = token_verifier

        workers = BackgroundWorkers()
        if settings.events_enabled:
            consumer = RabbitMQEventConsumer(
                settings.broker_connection(),
                settings.consumer_topology(),
                EventProcessor(session_factory, build_handlers()),
                prefetch_count=settings.consumer_prefetch_count,
                retry_delay=settings.consumer_retry_delay_seconds,
            )
            workers.start(consumer.run(), name="event-consumer")
        try:
            yield
        finally:
            await workers.stop()
            await engine.dispose()

    app = FastAPI(title="JobBoard Applications Service", version="1.0.0", lifespan=lifespan)
    install_error_handlers(app)
    app.include_router(health_router)
    return app
