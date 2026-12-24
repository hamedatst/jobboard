"""Employer review: applicant lists and status updates, and retention after closing.

SRS: "Application tracking and review", "Application resources", data model.
"""

from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

from tests.support import COVER_LETTER, Accounts, ApplicationDesk, JobBoard, application_payload


def applicants_url(job_id: int | str) -> str:
    return f"/api/jobs/{job_id}/applications"


def status_url(application_id: int | str) -> str:
    return f"/api/applications/{application_id}/status"


@pytest.fixture
def job(employer: dict[str, str], job_board: JobBoard) -> dict[str, Any]:
    return job_board.create(employer)


@pytest.fixture
def application(
    candidate: dict[str, str], job: dict[str, Any], application_desk: ApplicationDesk
) -> dict[str, Any]:
    """An application of ``candidate`` for ``employer``'s job."""
    return application_desk.submit(candidate, job["id"])


# --- Applicant list ---------------------------------------------------------------------


def test_employer_sees_applicants_with_email_cover_letter_and_resume(
    client: TestClient,
    employer: dict[str, str],
    job: dict[str, Any],
    application: dict[str, Any],
    application_desk: ApplicationDesk,
) -> None:
    body = application_desk.applicants(employer, job["id"])

    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 1)
    assert body["items"] == [{**application, "candidate_email": "candidate@example.com"}]
    assert body["items"][0]["cover_letter"] == COVER_LETTER
    assert body["items"][0]["resume_url"] == "https://example.com/cv.pdf"


def test_applicants_are_listed_per_job_newest_first_and_paginated(
    client: TestClient,
    accounts: Accounts,
    employer: dict[str, str],
    job: dict[str, Any],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    other_job = job_board.create(employer, title="Another role")
    emails = [f"applicant-{n:02d}@example.com" for n in range(12)]
    for email in emails:
        application_desk.submit(accounts.auth_headers(email), job["id"], resume_url=None)
    application_desk.submit(accounts.auth_headers("elsewhere@example.com"), other_job["id"])

    pages = [application_desk.applicants(employer, job["id"], f"page={n}") for n in (1, 2)]

    assert [len(page["items"]) for page in pages] == [10, 2]
    assert {page["total"] for page in pages} == {12}
    listed = [item["candidate_email"] for page in pages for item in page["items"]]
    assert listed == list(reversed(emails))
    assert all(item["resume_url"] is None for page in pages for item in page["items"])


def test_a_job_without_applicants_has_an_empty_list(
    client: TestClient,
    employer: dict[str, str],
    job: dict[str, Any],
    application_desk: ApplicationDesk,
) -> None:
    assert application_desk.applicants(employer, job["id"]) == {
        "items": [],
        "page": 1,
        "page_size": 10,
        "total": 0,
    }


def test_other_employers_cannot_see_the_applicants(
    client: TestClient,
    other_employer: dict[str, str],
    job: dict[str, Any],
    application: dict[str, Any],
) -> None:
    response = client.get(applicants_url(job["id"]), headers=other_employer)

    assert response.status_code == 403
    assert response.json() == {
        "detail": "You can only review applications for your own job postings."
    }
    assert "candidate@example.com" not in response.text


def test_candidates_cannot_see_applicant_lists(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any], application: dict[str, Any]
) -> None:
    response = client.get(applicants_url(job["id"]), headers=candidate)

    assert response.status_code == 403
    assert response.json() == {"detail": "Only employer accounts can review applications."}


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer expired-or-forged"}])
def test_applicant_lists_require_authentication(
    client: TestClient, job: dict[str, Any], headers: dict[str, str]
) -> None:
    assert client.get(applicants_url(job["id"]), headers=headers).status_code == 401


@pytest.mark.parametrize(("job_id", "status_code"), [(999, 404), (0, 404), ("abc", 422)])
def test_applicant_list_of_a_missing_job(
    client: TestClient, employer: dict[str, str], job_id: int | str, status_code: int
) -> None:
    assert client.get(applicants_url(job_id), headers=employer).status_code == status_code


def test_applicant_list_rejects_invalid_pagination(
    client: TestClient, employer: dict[str, str], job: dict[str, Any]
) -> None:
    response = client.get(f"{applicants_url(job['id'])}?page_size=0", headers=employer)

    assert response.status_code == 422


# --- Status updates ---------------------------------------------------------------------


@pytest.mark.parametrize("new_status", ["Reviewed", "Rejected", "Submitted"])
def test_employer_updates_the_status(
    client: TestClient,
    employer: dict[str, str],
    application: dict[str, Any],
    new_status: str,
) -> None:
    response = client.patch(
        status_url(application["id"]), json={"status": new_status}, headers=employer
    )

    assert response.status_code == 200
    body = response.json()
    assert body == {**application, "status": new_status, "updated_at": body["updated_at"]}


def test_status_can_change_repeatedly(
    client: TestClient,
    employer: dict[str, str],
    job: dict[str, Any],
    application: dict[str, Any],
    application_desk: ApplicationDesk,
) -> None:
    for new_status in ("Reviewed", "Rejected", "Reviewed"):
        application_desk.set_status(employer, application["id"], new_status)

    assert application_desk.applicants(employer, job["id"])["items"][0]["status"] == "Reviewed"


def test_status_update_sets_updated_at(
    client: TestClient,
    employer: dict[str, str],
    application: dict[str, Any],
    application_desk: ApplicationDesk,
    engine: Engine,
) -> None:
    with engine.begin() as connection:
        connection.execute(
            text(
                "UPDATE applications SET created_at = '2026-01-01 08:00:00', "
                "updated_at = '2026-01-01 08:00:00' WHERE id = :id"
            ),
            {"id": application["id"]},
        )

    updated = application_desk.set_status(employer, application["id"], "Reviewed")

    created_at = datetime.fromisoformat(updated["created_at"])
    assert created_at == datetime.fromisoformat("2026-01-01T08:00:00+00:00")
    assert datetime.fromisoformat(updated["updated_at"]) > created_at


def test_status_update_changes_nothing_else(
    client: TestClient, employer: dict[str, str], application: dict[str, Any]
) -> None:
    response = client.patch(
        status_url(application["id"]),
        json={"status": "Reviewed", "cover_letter": "Rewritten by the employer!", "job_id": 999},
        headers=employer,
    )

    body = response.json()
    assert (body["cover_letter"], body["job_id"]) == (
        application["cover_letter"],
        application["job_id"],
    )


@pytest.mark.parametrize(
    "payload",
    [{}, {"status": None}, {"status": "Accepted"}, {"status": "reviewed"}, {"status": 1}],
)
def test_invalid_statuses_are_rejected(
    client: TestClient,
    employer: dict[str, str],
    job: dict[str, Any],
    application: dict[str, Any],
    application_desk: ApplicationDesk,
    payload: dict[str, Any],
) -> None:
    response = client.patch(status_url(application["id"]), json=payload, headers=employer)

    assert response.status_code == 422
    assert [error["loc"] for error in response.json()["detail"]] == [["body", "status"]]
    assert application_desk.applicants(employer, job["id"])["items"][0]["status"] == "Submitted"


@pytest.mark.parametrize("payload", [{"status": "Reviewed"}, {"status": "Bogus"}, {}])
def test_other_employers_cannot_update_the_status(
    client: TestClient,
    employer: dict[str, str],
    other_employer: dict[str, str],
    job: dict[str, Any],
    application: dict[str, Any],
    application_desk: ApplicationDesk,
    payload: dict[str, Any],
) -> None:
    response = client.patch(status_url(application["id"]), json=payload, headers=other_employer)

    assert response.status_code == 403
    assert application_desk.applicants(employer, job["id"])["items"][0]["status"] == "Submitted"


def test_candidates_cannot_update_statuses_even_of_their_own_applications(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job: dict[str, Any],
    application: dict[str, Any],
    application_desk: ApplicationDesk,
) -> None:
    response = client.patch(
        status_url(application["id"]), json={"status": "Reviewed"}, headers=candidate
    )

    assert response.status_code == 403
    assert application_desk.mine(candidate)["items"][0]["status"] == "Submitted"


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer expired-or-forged"}])
def test_status_updates_require_authentication(
    client: TestClient, application: dict[str, Any], headers: dict[str, str]
) -> None:
    response = client.patch(
        status_url(application["id"]), json={"status": "Reviewed"}, headers=headers
    )

    assert response.status_code == 401


@pytest.mark.parametrize(
    ("application_id", "status_code"), [(999, 404), (0, 404), (2**31, 404), ("x", 422)]
)
def test_updating_a_missing_application(
    client: TestClient, employer: dict[str, str], application_id: int | str, status_code: int
) -> None:
    response = client.patch(
        status_url(application_id), json={"status": "Reviewed"}, headers=employer
    )

    assert response.status_code == status_code
    if status_code == 404:
        assert response.json() == {"detail": "The application was not found."}


# --- Retention after closing a job ---------------------------------------------------------


def test_closing_a_job_keeps_its_applications_reviewable(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job: dict[str, Any],
    application: dict[str, Any],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
    engine: Engine,
) -> None:
    job_board.close(employer, job["id"])

    applicants = application_desk.applicants(employer, job["id"])
    assert [item["id"] for item in applicants["items"]] == [application["id"]]
    assert application_desk.set_status(employer, application["id"], "Reviewed")["status"] == (
        "Reviewed"
    )
    assert application_desk.mine(candidate)["items"][0]["status"] == "Reviewed"
    with engine.connect() as connection:
        stored = connection.execute(text("SELECT count(*) FROM applications")).scalar_one()
    assert stored == 1


def test_the_database_keeps_applications_from_losing_their_job(
    client: TestClient, job: dict[str, Any], application: dict[str, Any], engine: Engine
) -> None:
    """Jobs are never deleted by the application; the foreign key protects applications too."""
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text("DELETE FROM jobs WHERE id = :id"), {"id": job["id"]})


# --- Evaluation scenario --------------------------------------------------------------------


def test_complete_application_workflow(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    other_candidate: dict[str, str],
    other_employer: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    """Publish, find, apply, reject duplicates, review, track, close (SRS scenarios)."""
    job = job_board.create(employer, title="Platform Engineer", work_mode="Remote")
    found = client.get("/api/jobs?q=platform&work_mode=Remote").json()["items"]
    assert [item["id"] for item in found] == [job["id"]]

    application = application_desk.submit(candidate, job["id"], resume_url=None)
    duplicate = client.post(
        f"/api/jobs/{job['id']}/applications", json=application_payload(), headers=candidate
    )
    assert duplicate.status_code == 409
    assert client.post("/api/jobs", json={}, headers=candidate).status_code == 403
    assert (
        client.patch(f"/api/jobs/{job['id']}", json={"title": "Taken over"}, headers=other_employer)
    ).status_code == 403

    applicants = application_desk.applicants(employer, job["id"])["items"]
    assert [item["candidate_email"] for item in applicants] == ["candidate@example.com"]
    application_desk.set_status(employer, application["id"], "Reviewed")
    assert application_desk.mine(candidate)["items"][0]["status"] == "Reviewed"

    job_board.close(employer, job["id"])
    late = client.post(
        f"/api/jobs/{job['id']}/applications", json=application_payload(), headers=other_candidate
    )
    assert late.status_code == 409
    assert client.get(f"/api/jobs/{job['id']}").status_code == 404
    assert application_desk.mine(candidate)["items"][0]["job_status"] == "Closed"
    assert application_desk.applicants(employer, job["id"])["total"] == 1
