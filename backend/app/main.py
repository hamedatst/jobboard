"""FastAPI application factory and ASGI entry point (``app.main:app``)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.health import router as health_router
from applications.public import router as applications_router
from identity.public import router as identity_router
from jobs.public import router as jobs_router
from shared.config import get_access_token_settings, get_database_settings
from shared.database import create_database_engine
from shared.errors import register_error_handlers

API_PREFIX = "/api"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Validate configuration, create the database engine, release it at shutdown.

    Missing or invalid settings (e.g. no ``ACCESS_TOKEN_SECRET``) stop the
    startup with a validation error. Creating the engine does not open a
    connection, so the backend starts (and reports 503 on the health endpoint)
    even while PostgreSQL is unavailable.
    """
    get_access_token_settings()
    engine = create_database_engine(get_database_settings())
    app.state.database_engine = engine
    try:
        yield
    finally:
        engine.dispose()


def create_app() -> FastAPI:
    """Build the application and register the routes of every component."""
    app = FastAPI(
        title="JobBoard API",
        version="0.4.0",
        lifespan=lifespan,
        docs_url=f"{API_PREFIX}/docs",
        redoc_url=None,
        openapi_url=f"{API_PREFIX}/openapi.json",
    )
    register_error_handlers(app)
    app.include_router(health_router, prefix=API_PREFIX)
    app.include_router(identity_router, prefix=API_PREFIX)
    app.include_router(jobs_router, prefix=API_PREFIX)
    app.include_router(applications_router, prefix=API_PREFIX)
    return app


app = create_app()
