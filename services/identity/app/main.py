"""Identity service application factory.

Run with ``uvicorn app.main:create_app --factory``.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.health import router as health_router
from app.config import Settings
from app.db.session import create_engine, create_session_factory
from app.events.publisher import RabbitMQPublisher
from app.events.relay import OutboxRelay
from app.workers import BackgroundWorkers


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(settings)
        session_factory = create_session_factory(engine)
        app.state.settings = settings
        app.state.engine = engine
        app.state.session_factory = session_factory

        workers = BackgroundWorkers()
        publisher: RabbitMQPublisher | None = None
        if settings.events_enabled:
            publisher = RabbitMQPublisher(settings.broker_connection(), settings.events_exchange)
            relay = OutboxRelay(
                session_factory,
                publisher,
                producer=settings.service_name,
                batch_size=settings.outbox_batch_size,
                poll_interval=settings.outbox_poll_interval_seconds,
            )
            workers.start(relay.run(), name="outbox-relay")
        try:
            yield
        finally:
            await workers.stop()
            if publisher is not None:
                await publisher.close()
            await engine.dispose()

    app = FastAPI(title="JobBoard Identity Service", version="1.0.0", lifespan=lifespan)
    app.include_router(health_router)
    return app
