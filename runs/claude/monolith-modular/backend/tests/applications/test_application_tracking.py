"""Candidate application tracking: ``GET /api/me/applications``.

SRS: "Application tracking and review", "Application resources", pagination.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.support import ApplicationDesk, JobBoard

MY_APPLICATIONS_URL = "/api/me/applications"


def test_candidate_sees_own_applications_with_job_title_date_and_status(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    job = job_board.create(employer, title="Data Engineer", company_name="Pipeline Ltd")
    application = application_desk.submit(candidate, job["id"])

    body = application_desk.mine(candidate)

    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 1)
    assert body["items"] == [
        {
            **application,
            "job_title": "Data Engineer",
            "company_name": "Pipeline Ltd",
            "job_status": "Published",
        }
    ]


def test_candidates_see_only_their_own_applications(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    other_candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    job = job_board.create(employer)
    own = application_desk.submit(candidate, job["id"])
    application_desk.submit(other_candidate, job["id"])

    items = application_desk.mine(candidate)["items"]

    assert [item["id"] for item in items] == [own["id"]]


def test_a_new_candidate_has_no_applications(
    client: TestClient, candidate: dict[str, str], application_desk: ApplicationDesk
) -> None:
    assert application_desk.mine(candidate) == {"items": [], "page": 1, "page_size": 10, "total": 0}


def test_applications_are_listed_newest_first(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
    engine: Engine,
) -> None:
    first = application_desk.submit(candidate, job_board.create(employer, title="First")["id"])
    application_desk.submit(candidate, job_board.create(employer, title="Second")["id"])
    # Submission time, not the identifier, decides the order.
    with engine.begin() as connection:
        connection.execute(
            text("UPDATE applications SET created_at = '2030-01-01 00:00:00' WHERE id = :id"),
            {"id": first["id"]},
        )

    titles = [item["job_title"] for item in application_desk.mine(candidate)["items"]]

    assert titles == ["First", "Second"]


def test_applications_are_paginated_without_gaps_or_duplicates(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    submitted = [
        application_desk.submit(candidate, job_board.create(employer, title=f"Role {n:02d}")["id"])
        for n in range(12)
    ]

    pages = [application_desk.mine(candidate, f"page={page}&page_size=5") for page in (1, 2, 3)]

    assert [len(page["items"]) for page in pages] == [5, 5, 2]
    assert {page["total"] for page in pages} == {12}
    listed = [item["id"] for page in pages for item in page["items"]]
    assert listed == [application["id"] for application in reversed(submitted)]
    assert len(application_desk.mine(candidate)["items"]) == 10  # default page size


def test_the_list_can_be_restricted_to_one_job(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    job = job_board.create(employer, title="Wanted")
    other_job = job_board.create(employer, title="Other")
    application = application_desk.submit(candidate, job["id"])
    application_desk.submit(candidate, other_job["id"])
    unapplied_job = job_board.create(employer, title="Not applied")

    assert [
        item["id"] for item in application_desk.mine(candidate, f"job_id={job['id']}")["items"]
    ] == [application["id"]]
    assert application_desk.mine(candidate, f"job_id={unapplied_job['id']}")["total"] == 0
    assert application_desk.mine(candidate, "job_id=999")["total"] == 0


def test_candidate_sees_status_changes_made_by_the_employer(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    application = application_desk.submit(candidate, job_board.create(employer)["id"])

    application_desk.set_status(employer, application["id"], "Reviewed")

    assert application_desk.mine(candidate)["items"][0]["status"] == "Reviewed"


def test_applications_remain_visible_after_the_job_is_closed(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    job = job_board.create(employer, title="Soon closed")
    application = application_desk.submit(candidate, job["id"])

    job_board.close(employer, job["id"])

    items = application_desk.mine(candidate)["items"]
    assert [(item["id"], item["job_title"], item["job_status"]) for item in items] == [
        (application["id"], "Soon closed", "Closed")
    ]
    assert items[0]["status"] == "Submitted"


def test_employers_have_no_application_list(client: TestClient, employer: dict[str, str]) -> None:
    response = client.get(MY_APPLICATIONS_URL, headers=employer)

    assert response.status_code == 403


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer expired-or-forged"}])
def test_the_list_requires_authentication(client: TestClient, headers: dict[str, str]) -> None:
    assert client.get(MY_APPLICATIONS_URL, headers=headers).status_code == 401


@pytest.mark.parametrize(
    "query", ["page=0", "page_size=0", "page_size=101", "page=x", "job_id=0", "job_id=abc"]
)
def test_invalid_query_values_return_422(
    client: TestClient, candidate: dict[str, str], query: str
) -> None:
    response = client.get(f"{MY_APPLICATIONS_URL}?{query}", headers=candidate)

    assert response.status_code == 422


def test_pages_after_the_last_one_are_empty(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    application_desk.submit(candidate, job_board.create(employer)["id"])

    body: dict[str, Any] = application_desk.mine(candidate, "page=5")

    assert (body["items"], body["total"]) == ([], 1)
