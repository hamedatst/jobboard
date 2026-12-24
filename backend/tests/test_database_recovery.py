"""Database outage and recovery of the complete application (SRS "Reliability").

While the database is unreachable, every endpoint that needs it fails with
HTTP 503 and a generic message (no internals), nothing is partially stored,
and the backend recovers without a restart once the database is back. The
outage is simulated with a database file whose connections can be refused;
the same scenario against PostgreSQL in Docker Compose is covered by
``scripts/check-db-recovery.sh`` (external evaluation).
"""

from dataclasses import dataclass
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.exc import OperationalError

from shared.errors import SERVICE_UNAVAILABLE_MESSAGE
from tests.support import (
    DEFAULT_PASSWORD,
    Accounts,
    ApplicationDesk,
    DatabaseFile,
    JobBoard,
    application_payload,
    job_payload,
    start_backend,
)

UNAVAILABLE = {"detail": SERVICE_UNAVAILABLE_MESSAGE}


@dataclass
class Running:
    """The backend with existing accounts, a job and an application."""

    client: TestClient
    database: DatabaseFile
    employer: dict[str, str]
    candidate: dict[str, str]
    job: dict[str, Any]
    application: dict[str, Any]


@pytest.fixture
def running(database_file: DatabaseFile, configured_environment: None) -> Running:
    client = start_backend(database_file.engine())
    accounts = Accounts(client)
    employer = accounts.auth_headers("employer@example.com", role="Employer")
    candidate = accounts.auth_headers("candidate@example.com")
    job = JobBoard(client).create(employer)
    application = ApplicationDesk(client).submit(candidate, job["id"])
    return Running(client, database_file, employer, candidate, job, application)


def requests_during_an_outage(running: Running) -> dict[str, Any]:
    """One request per endpoint that needs the database."""
    client, job_id = running.client, running.job["id"]
    new_account = {"email": "new@example.com", "password": DEFAULT_PASSWORD, "role": "Candidate"}
    login = {"email": "candidate@example.com", "password": DEFAULT_PASSWORD}
    return {
        "register": client.post("/api/auth/register", json=new_account),
        "login": client.post("/api/auth/login", json=login),
        "current user": client.get("/api/auth/me", headers=running.candidate),
        "search": client.get("/api/jobs?q=backend"),
        "job details": client.get(f"/api/jobs/{job_id}"),
        "create job": client.post("/api/jobs", json=job_payload(), headers=running.employer),
        "update job": client.patch(
            f"/api/jobs/{job_id}", json={"status": "Closed"}, headers=running.employer
        ),
        "employer jobs": client.get("/api/employer/jobs", headers=running.employer),
        "apply": client.post(
            f"/api/jobs/{job_id}/applications",
            json=application_payload(),
            headers=running.candidate,
        ),
        "my applications": client.get("/api/me/applications", headers=running.candidate),
        "applicants": client.get(f"/api/jobs/{job_id}/applications", headers=running.employer),
        "review": client.patch(
            f"/api/applications/{running.application['id']}/status",
            json={"status": "Rejected"},
            headers=running.employer,
        ),
    }


def test_every_database_backed_endpoint_returns_503_during_an_outage(running: Running) -> None:
    running.database.available = False

    responses = requests_during_an_outage(running)

    for name, response in responses.items():
        assert response.status_code == 503, name
        assert response.json() == UNAVAILABLE, name
        for internal in ("refused", "jobboard.db", "sqlite", "Traceback"):
            assert internal not in response.text, name
    health = running.client.get("/api/health")
    assert health.status_code == 503
    assert health.json() == {"status": "unavailable", "database": "unavailable"}


def test_the_backend_recovers_without_a_restart_and_without_data_loss(running: Running) -> None:
    running.database.available = False
    requests_during_an_outage(running)
    running.database.available = True
    client, desk = running.client, ApplicationDesk(running.client)

    assert client.get("/api/health").json() == {"status": "ok", "database": "ok"}
    # Existing data is intact; nothing attempted during the outage was stored.
    assert client.get(f"/api/jobs/{running.job['id']}").json() == running.job
    assert [item["status"] for item in desk.mine(running.candidate)["items"]] == ["Submitted"]
    assert client.get("/api/employer/jobs", headers=running.employer).json()["total"] == 1
    login = {"email": "new@example.com", "password": DEFAULT_PASSWORD}
    assert client.post("/api/auth/login", json=login).status_code == 401
    # Existing accounts and tokens work, and new writes succeed.
    assert Accounts(client).login("candidate@example.com")
    assert Accounts(client).register("new@example.com")["email"] == "new@example.com"
    reviewed = desk.set_status(running.employer, running.application["id"], "Reviewed")
    assert reviewed["status"] == "Reviewed"
    assert JobBoard(client).create(running.employer, title="After the outage")["id"]


def test_the_backend_recovers_from_repeated_outages(running: Running) -> None:
    for _ in range(3):
        running.database.available = False
        assert running.client.get("/api/jobs").status_code == 503
        running.database.available = True
        assert running.client.get("/api/jobs").json()["total"] == 1


def test_a_connection_lost_during_a_write_stores_nothing_and_later_requests_succeed(
    running: Running,
) -> None:
    """The database goes away between the checks and the write of a request."""
    engine = running.database.engine()
    client = start_backend(engine)
    url = f"/api/applications/{running.application['id']}/status"

    def lose_connection(_: Any, __: Any, statement: str, *___: Any) -> None:
        if statement.lstrip().upper().startswith("UPDATE APPLICATIONS"):
            raise OperationalError(statement, None, ConnectionError("server closed"))

    event.listen(engine, "before_cursor_execute", lose_connection)
    interrupted = client.patch(url, json={"status": "Rejected"}, headers=running.employer)
    event.remove(engine, "before_cursor_execute", lose_connection)
    after_failure = ApplicationDesk(client).mine(running.candidate)["items"]
    retried = client.patch(url, json={"status": "Reviewed"}, headers=running.employer)

    assert interrupted.status_code == 503
    assert interrupted.json() == UNAVAILABLE
    assert [item["status"] for item in after_failure] == ["Submitted"]
    assert retried.status_code == 200
    assert retried.json()["status"] == "Reviewed"
