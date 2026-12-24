"""Database outages and restarts: the service recovers by itself and keeps every account.

SRS "Health endpoint and recovery" and NFR-02. The outage is simulated at the connection level
(``DatabaseOutage``); a real PostgreSQL restart is part of the external evaluation.
"""

import errno
import socket

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from app.config import Settings
from app.main import create_app
from tests.conftest import DatabaseOutage, fast_password_hasher, running_client
from tests.test_auth_api import access_token, bearer, login, register

UNAVAILABLE = {"detail": "The service is temporarily unavailable."}


# A stopped database container can also surface as an OSError, which SQLAlchemy does not wrap:
# its host name no longer resolves, or nothing listens on the port any more.
UNREACHABLE_SERVER = pytest.mark.parametrize(
    "error",
    [
        socket.gaierror(socket.EAI_NONAME, "Name or service not known"),
        ConnectionRefusedError(errno.ECONNREFUSED, "Connection refused"),
    ],
    ids=["host-not-found", "connection-refused"],
)


async def test_the_service_recovers_from_a_database_outage_without_losing_accounts(
    settings: Settings, engine: AsyncEngine
) -> None:
    app = create_app(settings, password_hasher=fast_password_hasher())
    async with running_client(app) as client:
        outage = DatabaseOutage(app.state.engine)
        assert (await register(client)).status_code == 201
        token = await access_token(client)

        await outage.begin()
        during: list[httpx.Response] = [
            await client.get("/health"),
            await register(client, email="grace@example.com"),
            await login(client, "ada@example.com"),
            await client.get("/api/auth/me", headers=bearer(token)),
        ]

        outage.end()
        health = await client.get("/health")
        signed_in = await login(client, "ada@example.com")
        current = await client.get("/api/auth/me", headers=bearer(token))
        registered = await register(client, email="grace@example.com")

    assert [response.status_code for response in during] == [503] * 4
    assert during[2].json() == UNAVAILABLE
    assert health.status_code == 200
    assert signed_in.status_code == 200
    assert current.json()["email"] == "ada@example.com"
    assert registered.status_code == 201  # the attempt during the outage stored nothing


async def test_accounts_survive_a_restart_of_the_service(
    settings: Settings, engine: AsyncEngine
) -> None:
    async with running_client(
        create_app(settings, password_hasher=fast_password_hasher())
    ) as client:
        user = (await register(client, role="Employer")).json()
        token = await access_token(client)

    # A new instance, as after a restart. Tokens stay valid because the key comes from the
    # configuration (the SRS does not require this).
    async with running_client(
        create_app(settings, password_hasher=fast_password_hasher())
    ) as client:
        signed_in = await login(client, "ADA@example.com")
        current = await client.get("/api/auth/me", headers=bearer(token))
        duplicate = await register(client, email="Ada@Example.com")

    assert signed_in.status_code == 200
    assert signed_in.json()["user"] == user
    assert current.json() == user
    assert duplicate.status_code == 409


@UNREACHABLE_SERVER
async def test_an_unreachable_database_server_is_reported_as_unavailable_too(
    settings: Settings, engine: AsyncEngine, error: OSError
) -> None:
    app = create_app(settings, password_hasher=fast_password_hasher())
    async with running_client(app) as client:
        outage = DatabaseOutage(app.state.engine)
        assert (await register(client)).status_code == 201

        await outage.begin(error)
        health = await client.get("/health")
        during = await login(client, "ada@example.com")

        outage.end()
        after = await login(client, "ada@example.com")

    assert [health.status_code, during.status_code] == [503, 503]
    assert health.json()["database"] == "unavailable"
    assert during.json() == UNAVAILABLE
    assert after.status_code == 200
