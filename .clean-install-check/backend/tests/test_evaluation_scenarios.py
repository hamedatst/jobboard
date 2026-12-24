"""The evaluation scenarios of the SRS ("Evaluation scenarios"), one test each.

The scenarios run through the HTTP API of the complete application (all three
modules, the composition root and the real migrations). The restart scenario
uses a database file and two independent application instances, so that
nothing can survive in process memory. Starting the stack with Docker Compose
(the last scenario) is verified by the external evaluation runner.
"""

from dataclasses import dataclass
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.support import (
    Accounts,
    ApplicationDesk,
    DatabaseFile,
    JobBoard,
    application_payload,
    job_payload,
    start_backend,
)

JOB = {
    "title": "Platform Engineer",
    "company_name": "Northwind Analytics",
    "location": "Hamburg, Germany",
    "work_mode": "Remote",
    "employment_type": "Full-time",
}


@dataclass
class Marketplace:
    """An employer with a published job and a candidate, as in the scenarios."""

    client: TestClient
    employer: dict[str, str]
    candidate: dict[str, str]
    job: dict[str, Any]


@pytest.fixture
def marketplace(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
) -> Marketplace:
    return Marketplace(client, employer, candidate, job_board.create(employer, **JOB))


def test_candidate_and_employer_can_each_register_and_log_in(
    client: TestClient, accounts: Accounts
) -> None:
    for email, role in (("ada@example.com", "Candidate"), ("hiring@example.com", "Employer")):
        user = accounts.register(email, role=role)
        token = accounts.login(email.upper())

        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})

        assert me.status_code == 200
        assert me.json() == user
        assert user["role"] == role


def test_employer_can_publish_a_valid_job(client: TestClient, employer: dict[str, str]) -> None:
    response = client.post("/api/jobs", json=job_payload(**JOB), headers=employer)

    assert response.status_code == 201
    assert response.json()["status"] == "Published"
    assert client.get(f"/api/jobs/{response.json()['id']}").status_code == 200


def test_public_users_can_find_the_job_using_search_and_filters(
    marketplace: Marketplace, job_board: JobBoard
) -> None:
    job_board.create(marketplace.employer, title="Office Manager", work_mode="On-site")
    client = marketplace.client  # no Authorization header: a guest

    by_title = client.get("/api/jobs?q=platform").json()
    by_company = client.get("/api/jobs?q=NORTHWIND&location=hamburg").json()
    filtered = client.get("/api/jobs?work_mode=Remote&employment_type=Full-time").json()
    not_matching = client.get("/api/jobs?q=platform&work_mode=On-site").json()

    for page in (by_title, by_company, filtered):
        assert [job["id"] for job in page["items"]] == [marketplace.job["id"]]
    assert not_matching["total"] == 0
    details = client.get(f"/api/jobs/{marketplace.job['id']}")
    assert details.json()["description"] == job_payload()["description"]


def test_candidate_can_submit_an_application(marketplace: Marketplace) -> None:
    response = marketplace.client.post(
        f"/api/jobs/{marketplace.job['id']}/applications",
        json=application_payload(),
        headers=marketplace.candidate,
    )

    assert response.status_code == 201
    assert response.json()["status"] == "Submitted"


def test_a_duplicate_application_is_rejected(
    marketplace: Marketplace, application_desk: ApplicationDesk
) -> None:
    application_desk.submit(marketplace.candidate, marketplace.job["id"])

    duplicate = marketplace.client.post(
        f"/api/jobs/{marketplace.job['id']}/applications",
        json=application_payload(cover_letter="A second, different cover letter for the job."),
        headers=marketplace.candidate,
    )

    assert duplicate.status_code == 409
    assert application_desk.mine(marketplace.candidate)["total"] == 1


def test_a_candidate_cannot_publish_jobs(marketplace: Marketplace) -> None:
    response = marketplace.client.post(
        "/api/jobs", json=job_payload(title="Not allowed"), headers=marketplace.candidate
    )

    assert response.status_code == 403
    assert marketplace.client.get("/api/jobs").json()["total"] == 1


def test_one_employer_cannot_modify_another_employers_jobs(
    marketplace: Marketplace, other_employer: dict[str, str]
) -> None:
    url = f"/api/jobs/{marketplace.job['id']}"

    for changes in ({"title": "Taken over"}, {"status": "Closed"}, {"location": "Elsewhere"}):
        response = marketplace.client.patch(url, json=changes, headers=other_employer)
        assert response.status_code == 403

    assert marketplace.client.get(url).json() == marketplace.job


def test_employer_can_view_applicants_and_mark_an_application_as_reviewed(
    marketplace: Marketplace, application_desk: ApplicationDesk
) -> None:
    application = application_desk.submit(marketplace.candidate, marketplace.job["id"])

    applicants = application_desk.applicants(marketplace.employer, marketplace.job["id"])
    reviewed = application_desk.set_status(marketplace.employer, application["id"], "Reviewed")

    assert [item["candidate_email"] for item in applicants["items"]] == ["candidate@example.com"]
    assert applicants["items"][0]["cover_letter"] == application["cover_letter"]
    assert reviewed["status"] == "Reviewed"


def test_candidate_can_see_the_updated_status(
    marketplace: Marketplace, application_desk: ApplicationDesk
) -> None:
    application = application_desk.submit(marketplace.candidate, marketplace.job["id"])
    application_desk.set_status(marketplace.employer, application["id"], "Reviewed")

    items = application_desk.mine(marketplace.candidate)["items"]

    assert [(item["job_title"], item["status"]) for item in items] == [
        ("Platform Engineer", "Reviewed")
    ]


def test_a_closed_job_no_longer_accepts_applications(
    marketplace: Marketplace,
    other_candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    application = application_desk.submit(marketplace.candidate, marketplace.job["id"])
    job_board.close(marketplace.employer, marketplace.job["id"])

    late = marketplace.client.post(
        f"/api/jobs/{marketplace.job['id']}/applications",
        json=application_payload(),
        headers=other_candidate,
    )

    assert late.status_code == 409
    assert marketplace.client.get("/api/jobs?q=platform").json()["total"] == 0
    # The existing application is kept (SRS "Job management").
    assert [item["id"] for item in application_desk.mine(marketplace.candidate)["items"]] == [
        application["id"]
    ]


# --- The application remains available after restarting the backend ----------------------


@pytest.mark.usefixtures("configured_environment")
def test_the_application_remains_available_after_restarting_the_backend(
    database_file: DatabaseFile,
) -> None:
    first = start_backend(database_file.engine())
    accounts = Accounts(first)
    employer = accounts.auth_headers("hiring@example.com", role="Employer")
    candidate = accounts.auth_headers("ada@example.com")
    job = JobBoard(first).create(employer, **JOB)
    application = ApplicationDesk(first).submit(candidate, job["id"])
    database_file.dispose()  # the first backend process ends

    restarted = start_backend(database_file.engine())

    desk = ApplicationDesk(restarted)
    # A token issued before the restart stays valid (same ACCESS_TOKEN_SECRET) ...
    [listed] = desk.mine(candidate)["items"]
    assert {key: listed[key] for key in application} == application
    assert listed["job_title"] == "Platform Engineer"
    # ... and the accounts can log in again with their passwords.
    fresh = {"Authorization": f"Bearer {Accounts(restarted).login('HIRING@example.com')}"}
    assert [item["id"] for item in desk.applicants(fresh, job["id"])["items"]] == [
        application["id"]
    ]
    assert restarted.get(f"/api/jobs/{job['id']}").json() == job
