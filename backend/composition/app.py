"""FastAPI application factory assembling all modular monolith routers."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from applications.api.router import router as applications_router
from composition.health import router as health_router
from identity.api.router import router as identity_router
from jobs.api.router import router as jobs_router
from shared.config import Settings, get_settings
from shared.database import reset_database_state
from shared.errors import register_error_handlers


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Manage application startup and clean shutdown of database pools."""
    yield
    reset_database_state()


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and wire the single deployable FastAPI modular monolith app."""
    active_settings = settings or get_settings()

    app = FastAPI(
        title=active_settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=active_settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_error_handlers(app)

    # Composition-owned health check
    app.include_router(health_router)

    # Business module API routers
    app.include_router(identity_router)
    app.include_router(jobs_router)
    app.include_router(applications_router)

    return app
