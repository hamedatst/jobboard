import base64
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import Settings
from app.db import models  # noqa: F401  (registers the models on the metadata)
from app.db.base import Base
from app.domain import Role

# Stand-in for the Identity service's key pair, generated for each test run.
SIGNING_KEY = Ed25519PrivateKey.generate()
PUBLIC_KEY = base64.b64encode(
    SIGNING_KEY.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw
    )
).decode("ascii")
ISSUER = "jobboard-identity"
AUDIENCE = "jobboard-api"


def issue_token(
    user_id: int,
    role: Role | str,
    /,
    *,
    key: Ed25519PrivateKey = SIGNING_KEY,
    lifetime: timedelta = timedelta(minutes=5),
    **claims: Any,
) -> str:
    """Create a token exactly as the Identity service does (same algorithm and claims)."""
    issued_at = datetime.now(UTC).replace(microsecond=0)
    payload = {
        "sub": str(user_id),
        "role": str(role),
        "iat": issued_at,
        "exp": issued_at + lifetime,
        "iss": ISSUER,
        "aud": AUDIENCE,
    } | claims
    return jwt.encode(payload, key, algorithm="EdDSA")


@pytest.fixture
def database_url(tmp_path: Path) -> str:
    return f"sqlite+aiosqlite:///{tmp_path / 'applications-test.db'}"


@pytest.fixture
def settings(database_url: str) -> Settings:
    return Settings(database_url=database_url, events_enabled=False, jwt_public_key=PUBLIC_KEY)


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
