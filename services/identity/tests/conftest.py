import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import pytest
from argon2 import PasswordHasher as Argon2Hasher
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import FastAPI
from sqlalchemy import event
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import Settings
from app.db import models  # noqa: F401  (registers the models on the metadata)
from app.db.base import Base
from app.main import create_app
from app.security.keys import encode_private_key
from app.security.passwords import PasswordHasher

# A throwaway signing key generated for each test run.
SIGNING_KEY = Ed25519PrivateKey.generate()
PRIVATE_KEY = encode_private_key(SIGNING_KEY)


def fast_password_hasher() -> PasswordHasher:
    """Argon2id with minimal cost parameters, so the suite stays fast."""
    return PasswordHasher(Argon2Hasher(time_cost=1, memory_cost=8, parallelism=1))


@pytest.fixture
def database_url(tmp_path: Path) -> str:
    return f"sqlite+aiosqlite:///{tmp_path / 'identity-test.db'}"


@pytest.fixture
def settings(database_url: str) -> Settings:
    return Settings(database_url=database_url, events_enabled=False, jwt_private_key=PRIVATE_KEY)


@pytest.fixture
async def engine(database_url: str) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(database_url)
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest.fixture
def session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)


@asynccontextmanager
async def running_client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    """Run the application lifespan and yield an in-process HTTP client."""
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield client


@pytest.fixture
async def client(settings: Settings, engine: AsyncEngine) -> AsyncIterator[httpx.AsyncClient]:
    """An in-process client for the full application, backed by a migrated test database."""
    app = create_app(settings, password_hasher=fast_password_hasher())
    async with running_client(app) as client:
        yield client


class DatabaseOutage:
    """Makes an engine's database unreachable, as a stopped or restarting server would.

    While the outage lasts, pooled connections are gone and every new connection attempt fails
    (by default with the driver's ``OperationalError``). Afterwards connections succeed again.
    The database itself is untouched, so it still holds every committed row once the outage is
    over.
    """

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine
        self._error: Exception | None = None
        event.listen(engine.sync_engine, "do_connect", self._connect)

    def _connect(self, *_: object) -> None:
        if self._error is not None:
            raise self._error

    async def begin(self, error: Exception | None = None) -> None:
        """Start the outage; new connections fail with ``error`` (default: the driver's error).

        A stopped container can also surface as an ``OSError`` (e.g. ``socket.gaierror`` when its
        host name no longer resolves), which SQLAlchemy passes through without wrapping it.
        """
        self._error = error or sqlite3.OperationalError("unable to open database file")
        await self._engine.dispose()  # existing connections are lost, as in a server restart

    def end(self) -> None:
        self._error = None
