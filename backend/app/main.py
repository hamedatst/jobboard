"""FastAPI application factory and ASGI entry point (``app.main:app``)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.health import router as health_router
from shared.config import get_settings
from shared.database import create_database_engine

API_PREFIX = "/api"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Create the database engine at startup and release it at shutdown.

    Creating the engine does not open a connection, so the backend starts (and
    reports 503 on the health endpoint) even while PostgreSQL is unavailable.
    """
    engine = create_database_engine(get_settings())
    app.state.database_engine = engine
    try:
        yield
    finally:
        engine.dispose()


def create_app() -> FastAPI:
    """Build the application and register the routes of every component."""
    app = FastAPI(
        title="JobBoard API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=f"{API_PREFIX}/docs",
        redoc_url=None,
        openapi_url=f"{API_PREFIX}/openapi.json",
    )
    app.include_router(health_router, prefix=API_PREFIX)
    return app


app = create_app()
