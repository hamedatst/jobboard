"""Employer job management: create, edit, close and list own jobs.

SRS: Job management; Authentication and authorization; API "Job resources".
"""

from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

from tests.support import JobBoard, job_payload

JOBS_URL = "/api/jobs"
EMPLOYER_JOBS_URL = "/api/employer/jobs"
JOB_FIELDS = {
    "id",
    "employer_id",
    "title",
    "company_name",
    "description",
    "location",
    "work_mode",
    "employment_type",
    "status",
    "created_at",
    "updated_at",
}
EMPLOYER_ONLY = {"detail": "Only employer accounts can manage job postings."}
NOT_OWNER = {"detail": "You can only manage your own job postings."}
NOT_FOUND = {"detail": "The job posting was not found."}


def job_url(job_id: int) -> str:
    return f"{JOBS_URL}/{job_id}"


def employer_id(client: TestClient, headers: dict[str, str]) -> int:
    user_id: int = client.get("/api/auth/me", headers=headers).json()["id"]
    return user_id


def error_fields(response: Any) -> set[str]:
    return {str(error["loc"][-1]) for error in response.json()["detail"]}


# --- Creation --------------------------------------------------------------


def test_employer_creates_a_published_job(client: TestClient, employer: dict[str, str]) -> None:
    response = client.post(JOBS_URL, json=job_payload(), headers=employer)

    assert response.status_code == 201
    body = response.json()
    assert set(body) == JOB_FIELDS
    assert isinstance(body["id"], int)
    assert body["employer_id"] == employer_id(client, employer)
    assert body["status"] == "Published"
    for field, value in job_payload().items():
        assert body[field] == value
    created_at = datetime.fromisoformat(body["created_at"])
    assert created_at.tzinfo is not None
    assert datetime.fromisoformat(body["updated_at"]) == created_at


@pytest.mark.parametrize(
    ("field", "values"),
    [
        ("work_mode", ["Remote", "Hybrid", "On-site"]),
        ("employment_type", ["Full-time", "Part-time", "Internship"]),
    ],
)
def test_every_work_mode_and_employment_type_is_accepted(
    client: TestClient, employer: dict[str, str], field: str, values: list[str]
) -> None:
    for value in values:
        response = client.post(JOBS_URL, json=job_payload(**{field: value}), headers=employer)
        assert response.status_code == 201, response.text
        assert response.json()[field] == value


def test_text_fields_are_trimmed(client: TestClient, employer: dict[str, str]) -> None:
    response = client.post(
        JOBS_URL,
        json=job_payload(title="  Data Engineer  ", location="\tRemote, EU\n"),
        headers=employer,
    )

    assert response.status_code == 201
    assert (response.json()["title"], response.json()["location"]) == (
        "Data Engineer",
        "Remote, EU",
    )


def test_server_controlled_fields_cannot_be_set_on_creation(
    client: TestClient, employer: dict[str, str], other_employer: dict[str, str]
) -> None:
    response = client.post(
        JOBS_URL,
        json=job_payload(employer_id=employer_id(client, other_employer), id=999),
        headers=employer,
    )

    assert response.status_code == 201
    assert response.json()["employer_id"] == employer_id(client, employer)
    assert response.json()["id"] != 999


BOUNDARIES = [
    # (field, shortest valid length, longest valid length)
    ("title", 3, 120),
    ("company_name", 2, 100),
    ("description", 30, 5000),
    ("location", 2, 100),
]


@pytest.mark.parametrize(("field", "minimum", "maximum"), BOUNDARIES)
def test_text_field_lengths_are_validated_at_the_boundaries(
    client: TestClient, employer: dict[str, str], field: str, minimum: int, maximum: int
) -> None:
    def create(length: int) -> int:
        body = job_payload(**{field: "a" * length})
        return client.post(JOBS_URL, json=body, headers=employer).status_code

    assert create(minimum) == 201
    assert create(maximum) == 201
    assert create(minimum - 1) == 422
    assert create(maximum + 1) == 422


@pytest.mark.parametrize(
    "invalid",
    [
        {"title": "   "},
        {"title": "  ab  "},  # 2 characters after trimming
        {"description": " " * 40},
        {"work_mode": "Onsite"},
        {"work_mode": "remote"},
        {"employment_type": "Contract"},
        {"title": 42},
        {"status": "Draft"},
    ],
)
def test_invalid_values_are_rejected(
    client: TestClient, employer: dict[str, str], invalid: dict[str, Any]
) -> None:
    response = client.post(JOBS_URL, json=job_payload(**invalid), headers=employer)

    assert response.status_code == 422
    assert error_fields(response) == set(invalid)


@pytest.mark.parametrize(
    "field",
    ["title", "company_name", "description", "location", "work_mode", "employment_type"],
)
def test_each_required_field_must_be_present(
    client: TestClient, employer: dict[str, str], field: str
) -> None:
    body = job_payload()
    del body[field]

    response = client.post(JOBS_URL, json=body, headers=employer)

    assert response.status_code == 422
    assert error_fields(response) == {field}


def test_validation_errors_do_not_echo_the_submitted_text(
    client: TestClient, employer: dict[str, str]
) -> None:
    response = client.post(
        JOBS_URL, json=job_payload(title="x" * 121 + "SECRET-MARKER"), headers=employer
    )

    assert response.status_code == 422
    assert "SECRET-MARKER" not in response.text


def test_candidates_cannot_create_jobs(client: TestClient, candidate: dict[str, str]) -> None:
    response = client.post(JOBS_URL, json=job_payload(), headers=candidate)

    assert response.status_code == 403
    assert response.json() == EMPLOYER_ONLY


def test_candidates_are_refused_before_their_input_is_validated(
    client: TestClient, candidate: dict[str, str]
) -> None:
    assert client.post(JOBS_URL, json={}, headers=candidate).status_code == 403


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer not-a-token"}, {"Authorization": "Basic abc"}]
)
def test_job_creation_requires_authentication(client: TestClient, headers: dict[str, str]) -> None:
    response = client.post(JOBS_URL, json=job_payload(), headers=headers)

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_creation_can_explicitly_publish_or_create_a_closed_job(
    client: TestClient, employer: dict[str, str]
) -> None:
    published = client.post(JOBS_URL, json=job_payload(status="Published"), headers=employer)
    closed = client.post(JOBS_URL, json=job_payload(status="Closed"), headers=employer)

    assert (published.json()["status"], closed.json()["status"]) == ("Published", "Closed")


# --- Editing and closing ---------------------------------------------------


def test_owner_updates_only_the_supplied_fields(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    job = job_board.create(employer)

    response = client.patch(
        job_url(job["id"]),
        json={"title": "Senior Backend Developer", "work_mode": "Remote"},
        headers=employer,
    )

    assert response.status_code == 200
    updated = response.json()
    assert (updated["title"], updated["work_mode"]) == ("Senior Backend Developer", "Remote")
    unchanged = JOB_FIELDS - {"title", "work_mode", "updated_at"}
    assert {field: updated[field] for field in unchanged} == {
        field: job[field] for field in unchanged
    }
    assert client.get(job_url(job["id"])).json() == updated


def test_every_editable_field_can_be_changed(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    job = job_board.create(employer)
    changes = {
        "title": "Platform Engineer",
        "company_name": "Globex",
        "description": "Operate the platform that runs every service of the company.",
        "location": "Remote",
        "work_mode": "Remote",
        "employment_type": "Part-time",
        "status": "Closed",
    }

    updated = job_board.update(employer, job["id"], **changes)

    assert {field: updated[field] for field in changes} == changes


def test_update_sets_updated_at(
    client: TestClient, employer: dict[str, str], job_board: JobBoard, engine: Engine
) -> None:
    job = job_board.create(employer)
    with engine.begin() as connection:  # move the creation into the past
        connection.execute(
            text("UPDATE jobs SET created_at = '2026-01-01 08:00:00', updated_at = created_at")
        )

    updated = job_board.update(employer, job["id"], title="Renamed position")

    created_at = datetime.fromisoformat(updated["created_at"])
    assert created_at == datetime.fromisoformat("2026-01-01T08:00:00+00:00")
    assert datetime.fromisoformat(updated["updated_at"]) > created_at


def test_owner_closes_and_reopens_a_job(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    job = job_board.create(employer)

    assert job_board.close(employer, job["id"])["status"] == "Closed"
    assert job_board.update(employer, job["id"], status="Published")["status"] == "Published"


def test_closed_jobs_remain_stored_and_editable_by_their_owner(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    job = job_board.close(employer, job_board.create(employer)["id"])

    updated = job_board.update(employer, job["id"], title="Still closed")

    assert (updated["title"], updated["status"]) == ("Still closed", "Closed")


def test_jobs_cannot_be_deleted(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    """Job deletion is excluded from the scope (SRS "Job management")."""
    job = job_board.create(employer)

    response = client.delete(f"{JOBS_URL}/{job['id']}", headers=employer)

    assert response.status_code == 405
    assert client.get(f"{JOBS_URL}/{job['id']}").status_code == 200


def test_other_employers_cannot_modify_a_job(
    client: TestClient,
    employer: dict[str, str],
    other_employer: dict[str, str],
    job_board: JobBoard,
) -> None:
    job = job_board.create(employer)

    for changes in ({"title": "Taken over"}, {"status": "Closed"}, {"title": "x"}, {}):
        response = client.patch(job_url(job["id"]), json=changes, headers=other_employer)
        assert response.status_code == 403, changes
        assert response.json() == NOT_OWNER

    assert client.get(job_url(job["id"])).json() == job


def test_candidates_cannot_modify_jobs(
    client: TestClient, employer: dict[str, str], candidate: dict[str, str], job_board: JobBoard
) -> None:
    job = job_board.create(employer)

    response = client.patch(job_url(job["id"]), json={"status": "Closed"}, headers=candidate)

    assert response.status_code == 403
    assert response.json() == EMPLOYER_ONLY


def test_job_updates_require_authentication(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    job = job_board.create(employer)

    assert client.patch(job_url(job["id"]), json={"status": "Closed"}).status_code == 401


@pytest.mark.parametrize("job_id", [999, 0, -1, 2**31, 10**30])
def test_updating_a_missing_job_returns_404(
    client: TestClient, employer: dict[str, str], job_id: int
) -> None:
    response = client.patch(job_url(job_id), json={"title": "Anything"}, headers=employer)

    assert response.status_code == 404
    assert response.json() == NOT_FOUND


@pytest.mark.parametrize(
    ("changes", "fields"),
    [
        ({"title": "ab"}, {"title"}),
        ({"description": "too short"}, {"description"}),
        ({"status": "Archived"}, {"status"}),
        ({"title": None}, {"title"}),
        ({"work_mode": None, "location": "L"}, {"work_mode", "location"}),
        ({}, {"body"}),
    ],
)
def test_invalid_updates_are_rejected_without_changes(
    client: TestClient,
    employer: dict[str, str],
    job_board: JobBoard,
    changes: dict[str, Any],
    fields: set[str],
) -> None:
    job = job_board.create(employer)

    response = client.patch(job_url(job["id"]), json=changes, headers=employer)

    assert response.status_code == 422
    assert error_fields(response) == fields
    assert client.get(job_url(job["id"])).json() == job


def test_ownership_and_ids_cannot_be_changed(
    client: TestClient,
    employer: dict[str, str],
    other_employer: dict[str, str],
    job_board: JobBoard,
) -> None:
    job = job_board.create(employer)

    response = client.patch(
        job_url(job["id"]),
        json={"title": "Same owner", "employer_id": employer_id(client, other_employer), "id": 5},
        headers=employer,
    )

    assert response.status_code == 200
    assert (response.json()["id"], response.json()["employer_id"]) == (
        job["id"],
        job["employer_id"],
    )


def test_non_numeric_job_ids_are_invalid_input(
    client: TestClient, employer: dict[str, str]
) -> None:
    assert (
        client.patch(f"{JOBS_URL}/abc", json={"title": "Valid"}, headers=employer).status_code
        == 422
    )


# --- Employer job listing --------------------------------------------------


def test_employer_lists_own_published_and_closed_jobs_newest_first(
    client: TestClient,
    employer: dict[str, str],
    other_employer: dict[str, str],
    job_board: JobBoard,
) -> None:
    first = job_board.create(employer, title="First job")
    second = job_board.create(employer, title="Second job")
    job_board.close(employer, first["id"])
    job_board.create(other_employer, title="Somebody else's job")

    response = client.get(EMPLOYER_JOBS_URL, headers=employer)

    assert response.status_code == 200
    body = response.json()
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 2)
    assert [(job["id"], job["status"]) for job in body["items"]] == [
        (second["id"], "Published"),
        (first["id"], "Closed"),
    ]


def test_employer_listing_is_paginated(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    ids = [job_board.create(employer, title=f"Job number {n}")["id"] for n in range(12)]

    first = client.get(EMPLOYER_JOBS_URL, headers=employer).json()
    second = client.get(f"{EMPLOYER_JOBS_URL}?page=2", headers=employer).json()

    assert (first["total"], len(first["items"]), len(second["items"])) == (12, 10, 2)
    listed = [job["id"] for job in first["items"] + second["items"]]
    assert listed == list(reversed(ids))


def test_employer_listing_is_empty_for_a_new_employer(
    client: TestClient, employer: dict[str, str]
) -> None:
    assert client.get(EMPLOYER_JOBS_URL, headers=employer).json() == {
        "items": [],
        "page": 1,
        "page_size": 10,
        "total": 0,
    }


def test_candidates_cannot_list_employer_jobs(
    client: TestClient, candidate: dict[str, str]
) -> None:
    response = client.get(EMPLOYER_JOBS_URL, headers=candidate)

    assert response.status_code == 403
    assert response.json() == EMPLOYER_ONLY


def test_employer_listing_requires_authentication(client: TestClient) -> None:
    assert client.get(EMPLOYER_JOBS_URL).status_code == 401


@pytest.mark.parametrize("query", ["page=0", "page_size=0", "page=-1", "page_size=abc"])
def test_employer_listing_rejects_invalid_pagination(
    client: TestClient, employer: dict[str, str], query: str
) -> None:
    assert client.get(f"{EMPLOYER_JOBS_URL}?{query}", headers=employer).status_code == 422


# --- Database integrity ------------------------------------------------------


def test_database_enforces_the_employer_foreign_key(engine: Engine) -> None:
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO jobs (employer_id, title, company_name, description, location,"
                " work_mode, employment_type) VALUES (424242, 'Title', 'Co', :description,"
                " 'Berlin', 'Remote', 'Full-time')"
            ),
            {"description": "d" * 30},
        )


@pytest.mark.parametrize(
    ("column", "value"),
    [("work_mode", "Office"), ("employment_type", "Freelance"), ("status", "Draft")],
)
def test_database_enforces_the_allowed_values(
    client: TestClient,
    employer: dict[str, str],
    job_board: JobBoard,
    engine: Engine,
    column: str,
    value: str,
) -> None:
    job = job_board.create(employer)

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(f"UPDATE jobs SET {column} = :value WHERE id = :id"),  # noqa: S608 - fixed column names
            {"value": value, "id": job["id"]},
        )
