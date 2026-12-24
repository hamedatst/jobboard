"""API gateway application factory.

Run with ``uvicorn app.main:create_app --factory``.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from app.api import router
from app.config import Settings
from app.health import HealthAggregator
from app.proxy import ReverseProxy


def create_app(
    settings: Settings | None = None, *, transport: httpx.AsyncBaseTransport | None = None
) -> FastAPI:
    """Create the gateway. ``transport`` lets tests replace the network with a mock."""
    settings = settings or Settings()
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        service_urls = settings.service_urls()
        async with httpx.AsyncClient(
            transport=transport,
            timeout=settings.upstream_timeout_seconds,
            follow_redirects=False,
            trust_env=False,  # service-to-service traffic never goes through an env proxy
        ) as client:
            app.state.proxy = ReverseProxy(client, service_urls)
            app.state.health_aggregator = HealthAggregator(
                client, service_urls, timeout=settings.health_timeout_seconds
            )
            yield

    # The gateway exposes no OpenAPI UI of its own; the API contract is defined in the SRS.
    app = FastAPI(
        title="JobBoard API Gateway",
        version="1.0.0",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.include_router(router)
    return app
