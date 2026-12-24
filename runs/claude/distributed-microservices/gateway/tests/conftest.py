from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from app.config import Settings
from app.main import create_app

Handler = Callable[[httpx.Request], httpx.Response]

SETTINGS = Settings(
    identity_service_url="http://identity:8000",
    jobs_service_url="http://jobs:8000",
    applications_service_url="http://applications:8000",
)


def gateway_with(handler: Handler) -> FastAPI:
    """Create a gateway whose upstream services are simulated by ``handler``."""
    return create_app(SETTINGS, transport=httpx.MockTransport(handler))


@asynccontextmanager
async def running_client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://gateway") as client:
            yield client
