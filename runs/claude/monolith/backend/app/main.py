"""FastAPI application factory.

Run with: ``uvicorn app.main:create_app --factory``.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import FastAPI

from app.api.errors import register_exception_handlers
from app.api.router import api_router
from app.core.config import Settings, get_settings
from app.core.passwords import PasswordHasher
from app.core.tokens import AccessTokenCodec
from app.db.database import Database


def create_app(
    settings: Settings | None = None,
    *,
    password_hasher: PasswordHasher | None = None,
) -> FastAPI:
    """Build the application. ``password_hasher`` lets tests use cheaper hash parameters."""
    resolved_settings = settings or get_settings()
    database = Database(
        resolved_settings.database_url,
        resolved_settings.database_connect_timeout_seconds,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        yield
        database.dispose()

    app = FastAPI(
        title="JobBoard API",
        version="0.2.0",
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    app.state.database = database
    app.state.password_hasher = password_hasher or PasswordHasher()
    app.state.token_codec = AccessTokenCodec(
        resolved_settings.jwt_secret_key.get_secret_value(),
        timedelta(minutes=resolved_settings.access_token_expire_minutes),
    )
    register_exception_handlers(app)
    app.include_router(api_router)
    return app
