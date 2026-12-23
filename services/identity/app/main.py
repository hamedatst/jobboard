"""Identity service application factory.

Run with ``uvicorn app.main:create_app --factory``.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.auth import router as auth_router
from app.api.errors import install_error_handlers
from app.api.health import router as health_router
from app.config import Settings
from app.db.session import create_engine, create_session_factory
from app.events.publisher import RabbitMQPublisher
from app.events.relay import OutboxRelay
from app.security.passwords import PasswordHasher
from app.security.tokens import AccessTokenIssuer, AccessTokenVerifier
from app.workers import BackgroundWorkers


def create_app(
    settings: Settings | None = None,
    *,
    password_hasher: PasswordHasher | None = None,
) -> FastAPI:
    """Build the application.

    ``password_hasher`` lets tests substitute cheaper Argon2 parameters; production uses the
    argon2-cffi defaults. A missing or malformed ``JWT_PRIVATE_KEY`` stops start-up here.
    """
    settings = settings or Settings()
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
    signing_key = settings.signing_key()
    token_issuer = AccessTokenIssuer(
        signing_key,
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
        ttl=settings.access_token_ttl,
    )
    token_verifier = AccessTokenVerifier(
        signing_key.public_key(),
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(settings)
        session_factory = create_session_factory(engine)
        app.state.settings = settings
        app.state.engine = engine
        app.state.session_factory = session_factory
        app.state.password_hasher = password_hasher or PasswordHasher()
        app.state.token_issuer = token_issuer
        app.state.token_verifier = token_verifier

        workers = BackgroundWorkers()
        publisher: RabbitMQPublisher | None = None
        relay: OutboxRelay | None = None
        if settings.events_enabled:
            publisher = RabbitMQPublisher(settings.broker_connection(), settings.events_exchange)
            relay = OutboxRelay(
                session_factory,
                publisher,
                producer=settings.service_name,
                batch_size=settings.outbox_batch_size,
                poll_interval=settings.outbox_poll_interval_seconds,
                flush_timeout=settings.outbox_flush_timeout_seconds,
            )
            workers.start(relay.run(), name="outbox-relay")
        app.state.outbox_relay = relay
        try:
            yield
        finally:
            await workers.stop()
            if publisher is not None:
                await publisher.close()
            await engine.dispose()

    app = FastAPI(title="JobBoard Identity Service", version="1.0.0", lifespan=lifespan)
    install_error_handlers(app)
    app.include_router(health_router)
    app.include_router(auth_router)
    return app
