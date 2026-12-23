"""Database outages and restarts: the service recovers by itself and keeps every application.

SRS "Health endpoint and recovery" and NFR-02. The outage is simulated at the connection level
(``DatabaseOutage``); a real PostgreSQL restart is part of the external evaluation.
"""

import errno
import socket

import httpx
import pytest
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.config import Settings
from app.domain import Role
from app.main import create_app
from tests.conftest import DatabaseOutage, running_client
from tests.test_applications_api import (
    CANDIDATE,
    CANDIDATE_ID,
    COVER_LETTER,
    EMPLOYER,
    EMPLOYER_ID,
    JOB_ID,
    OTHER_JOB_ID,
    Replication,
    apply,
)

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


@pytest.fixture
async def replication(session_factory: async_sessionmaker[AsyncSession]) -> Replication:
    replication = Replication(session_factory)
    await replication.user(CANDIDATE_ID, "ada@example.com")
    await replication.user(EMPLOYER_ID, "hr@acme.example", Role.EMPLOYER)
    await replication.job(JOB_ID)
    await replication.job(OTHER_JOB_ID, title="Data Analyst", company_name="Globex")
    return replication


async def test_the_service_recovers_from_a_database_outage_without_losing_applications(
    settings: Settings, engine: AsyncEngine, replication: Replication
) -> None:
    app = create_app(settings)
    async with running_client(app) as client:
        outage = DatabaseOutage(app.state.engine)
        application = await apply(client)
        status_path = f"/api/applications/{application['id']}/status"

        await outage.begin()
        during: list[httpx.Response] = [
            await client.get("/health"),
            await client.post(
                f"/api/jobs/{OTHER_JOB_ID}/applications",
                json={"cover_letter": COVER_LETTER},
                headers=CANDIDATE,
            ),
            await client.get("/api/me/applications", headers=CANDIDATE),
            await client.get(f"/api/jobs/{JOB_ID}/applications", headers=EMPLOYER),
            await client.patch(status_path, json={"status": "Rejected"}, headers=EMPLOYER),
        ]

        outage.end()
        health = await client.get("/health")
        own = await client.get("/api/me/applications", headers=CANDIDATE)
        reviewed = await client.patch(status_path, json={"status": "Reviewed"}, headers=EMPLOYER)
        second = await apply(client, OTHER_JOB_ID)

    assert [response.status_code for response in during] == [503] * 5
    assert during[2].json() == UNAVAILABLE
    assert health.status_code == 200
    assert own.json()["items"][0]["status"] == "Submitted"  # the update attempted meanwhile is lost
    assert own.json()["items"][0]["id"] == application["id"]
    assert reviewed.json()["status"] == "Reviewed"
    assert second["job_id"] == OTHER_JOB_ID


async def test_events_that_fail_during_an_outage_are_applied_when_redelivered(
    settings: Settings, engine: AsyncEngine, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    replication = Replication(session_factory)
    outage = DatabaseOutage(engine)

    await outage.begin()
    with pytest.raises(OperationalError):  # the consumer requeues the delivery (test_consumer.py)
        await replication.job(JOB_ID)
    outage.end()
    await replication.job(JOB_ID)  # the redelivery

    async with running_client(create_app(settings)) as client:
        application = await apply(client)

    assert application["job_id"] == JOB_ID


async def test_applications_survive_a_restart_of_the_service(
    settings: Settings, engine: AsyncEngine, replication: Replication
) -> None:
    async with running_client(create_app(settings)) as client:
        application = await apply(client)
        response = await client.patch(
            f"/api/applications/{application['id']}/status",
            json={"status": "Reviewed"},
            headers=EMPLOYER,
        )
        assert response.status_code == 200

    async with running_client(create_app(settings)) as client:  # a new instance, as after a restart
        own = await client.get("/api/me/applications", headers=CANDIDATE)
        applicants = await client.get(f"/api/jobs/{JOB_ID}/applications", headers=EMPLOYER)
        duplicate = await client.post(
            f"/api/jobs/{JOB_ID}/applications",
            json={"cover_letter": COVER_LETTER},
            headers=CANDIDATE,
        )

    assert [(item["id"], item["status"]) for item in own.json()["items"]] == [
        (application["id"], "Reviewed")
    ]
    assert applicants.json()["items"][0]["candidate_email"] == "ada@example.com"
    assert duplicate.status_code == 409


@UNREACHABLE_SERVER
async def test_an_unreachable_database_server_is_reported_as_unavailable_too(
    settings: Settings, engine: AsyncEngine, replication: Replication, error: OSError
) -> None:
    app = create_app(settings)
    async with running_client(app) as client:
        outage = DatabaseOutage(app.state.engine)

        await outage.begin(error)
        health = await client.get("/health")
        during = await client.post(
            f"/api/jobs/{JOB_ID}/applications",
            json={"cover_letter": COVER_LETTER},
            headers=CANDIDATE,
        )

        outage.end()
        listing = await client.get("/api/me/applications", headers=CANDIDATE)
        submitted = await apply(client)

    assert [health.status_code, during.status_code] == [503, 503]
    assert health.json()["database"] == "unavailable"
    assert during.json() == UNAVAILABLE
    assert listing.json()["total"] == 0  # the failed attempt stored nothing
    assert submitted["status"] == "Submitted"
