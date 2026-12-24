"""Database outages and restarts: the service recovers by itself and keeps every committed job.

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
from tests.conftest import DatabaseOutage, running_client
from tests.test_jobs_api import EMPLOYER, VALID_JOB, create_job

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


async def test_the_service_recovers_from_a_database_outage_without_losing_jobs(
    settings: Settings, engine: AsyncEngine
) -> None:
    app = create_app(settings)
    async with running_client(app) as client:
        outage = DatabaseOutage(app.state.engine)
        job = await create_job(client)

        await outage.begin()
        during: list[httpx.Response] = [
            await client.get("/health"),
            await client.get("/api/jobs"),
            await client.get(f"/api/jobs/{job['id']}"),
            await client.post("/api/jobs", json=VALID_JOB, headers=EMPLOYER),
            await client.patch(
                f"/api/jobs/{job['id']}", json={"status": "Closed"}, headers=EMPLOYER
            ),
            await client.get("/api/employer/jobs", headers=EMPLOYER),
        ]

        outage.end()
        health = await client.get("/health")
        details = await client.get(f"/api/jobs/{job['id']}")
        second = await create_job(client, title="Data Analyst")
        listing = await client.get("/api/jobs")

    assert [response.status_code for response in during] == [503] * 6
    assert during[3].json() == UNAVAILABLE
    assert health.status_code == 200
    assert details.json() == job  # neither lost nor changed by the update attempted meanwhile
    assert [item["id"] for item in listing.json()["items"]] == [second["id"], job["id"]]


async def test_jobs_survive_a_restart_of_the_service(
    settings: Settings, engine: AsyncEngine
) -> None:
    async with running_client(create_app(settings)) as client:
        published = await create_job(client)
        closed = await create_job(client, title="Closed position")
        response = await client.patch(
            f"/api/jobs/{closed['id']}", json={"status": "Closed"}, headers=EMPLOYER
        )
        assert response.status_code == 200

    async with running_client(create_app(settings)) as client:  # a new instance, as after a restart
        details = await client.get(f"/api/jobs/{published['id']}")
        own = await client.get("/api/employer/jobs", headers=EMPLOYER)

    assert details.json() == published
    assert [(item["id"], item["status"]) for item in own.json()["items"]] == [
        (closed["id"], "Closed"),
        (published["id"], "Published"),
    ]


@UNREACHABLE_SERVER
async def test_an_unreachable_database_server_is_reported_as_unavailable_too(
    settings: Settings, engine: AsyncEngine, error: OSError
) -> None:
    app = create_app(settings)
    async with running_client(app) as client:
        outage = DatabaseOutage(app.state.engine)
        job = await create_job(client)

        await outage.begin(error)
        health = await client.get("/health")
        search = await client.get("/api/jobs")
        update = await client.patch(
            f"/api/jobs/{job['id']}", json={"status": "Closed"}, headers=EMPLOYER
        )

        outage.end()
        details = await client.get(f"/api/jobs/{job['id']}")

    assert [health.status_code, search.status_code, update.status_code] == [503] * 3
    assert health.json()["database"] == "unavailable"
    assert update.json() == UNAVAILABLE
    assert details.json() == job
