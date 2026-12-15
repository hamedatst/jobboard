"""API tests for job creation, editing, closing, details, search, and employer listings.

Jobs and accounts are served from memory; SQL behaviour is covered by
``test_job_repository.py`` and ``tests/integration/test_jobs.py``.
"""

from collections.abc import Callable
from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.domain.enums import UserRole
from tests.support import InMemoryJobStore, LogIn, RegisterUser

pytestmark = pytest.mark.usefixtures("job_store")

VALID_JOB: dict[str, Any] = {
    "title": "Backend Engineer",
    "company_name": "Acme Corp",
    "description": "Build and maintain the services behind our recruitment platform.",
    "location": "Ferrara, Italy",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}

Headers = dict[str, str]
AuthFor = Callable[..., Headers]


@pytest.fixture
def auth_for(register_user: RegisterUser, log_in: LogIn) -> AuthFor:
    """Register an account (once) and return its Authorization header."""
    registered: set[str] = set()

    def headers(email: str, role: UserRole = UserRole.EMPLOYER) -> Headers:
        if email not in registered:
            register_user(email, role=role)
            registered.add(email)
        return {"Authorization": f"Bearer {log_in(email)}"}

    return headers


@pytest.fixture
def employer(auth_for: AuthFor) -> Headers:
    return auth_for("employer@example.com")


@pytest.fixture
def other_employer(auth_for: AuthFor) -> Headers:
    return auth_for("other-employer@example.com")


@pytest.fixture
def candidate(auth_for: AuthFor) -> Headers:
    return auth_for("candidate@example.com", UserRole.CANDIDATE)


def _job(**changes: Any) -> dict[str, Any]:
    payload = {**VALID_JOB, **changes}
    return {key: value for key, value in payload.items() if value is not None}


def _create(client: TestClient, headers: Headers, **changes: Any) -> dict[str, Any]:
    response = client.post("/api/jobs", json=_job(**changes), headers=headers)
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


# --- Creation -------------------------------------------------------------------------------


def test_employer_creates_a_published_job(client: TestClient, employer: Headers) -> None:
    response = client.post("/api/jobs", json=VALID_JOB, headers=employer)

    assert response.status_code == 201
    job = response.json()
    assert set(job) == {
        "id",
        "employer_id",
        *VALID_JOB,
        "status",
        "created_at",
        "updated_at",
    }
    assert {key: job[key] for key in VALID_JOB} == VALID_JOB
    assert job["status"] == "Published"
    assert job["employer_id"] == 1
    assert datetime.fromisoformat(job["created_at"]).tzinfo is not None


def test_new_jobs_are_published_even_if_another_status_is_sent(
    client: TestClient, employer: Headers
) -> None:
    assert _create(client, employer, status="Closed")["status"] == "Published"


def test_surrounding_whitespace_is_ignored(client: TestClient, employer: Headers) -> None:
    job = _create(client, employer, title="  Data Analyst  ", location=" Rome ")

    assert (job["title"], job["location"]) == ("Data Analyst", "Rome")


def test_candidate_cannot_create_jobs(client: TestClient, candidate: Headers) -> None:
    response = client.post("/api/jobs", json=VALID_JOB, headers=candidate)

    assert response.status_code == 403


def test_guest_cannot_create_jobs(client: TestClient) -> None:
    response = client.post("/api/jobs", json=VALID_JOB)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"title": "AB"}, "title"),
        ({"title": "x" * 121}, "title"),
        ({"title": "   ab   "}, "title"),
        ({"title": None}, "title"),
        ({"company_name": "A"}, "company_name"),
        ({"company_name": "x" * 101}, "company_name"),
        ({"description": "x" * 29}, "description"),
        ({"description": "x" * 5001}, "description"),
        ({"location": "R"}, "location"),
        ({"location": "x" * 101}, "location"),
        ({"work_mode": "Anywhere"}, "work_mode"),
        ({"work_mode": "remote"}, "work_mode"),
        ({"employment_type": "Contract"}, "employment_type"),
        ({"employment_type": None}, "employment_type"),
        ({"title": 123}, "title"),
    ],
)
def test_invalid_job_fields_are_rejected_with_422(
    client: TestClient, employer: Headers, changes: dict[str, Any], field: str
) -> None:
    payload = {**VALID_JOB, **changes}
    payload = {key: value for key, value in payload.items() if value is not None}

    response = client.post("/api/jobs", json=payload, headers=employer)

    assert response.status_code == 422
    assert [error["loc"] for error in response.json()["detail"]] == [["body", field]]


@pytest.mark.parametrize(
    "changes",
    [
        {"title": "ABC"},
        {"title": "x" * 120},
        {"company_name": "AB", "location": "Ro"},
        {"description": "x" * 30},
        {"description": "x" * 5000},
        {"work_mode": "On-site", "employment_type": "Internship"},
        {"work_mode": "Remote", "employment_type": "Part-time"},
    ],
)
def test_boundary_values_are_accepted(
    client: TestClient, employer: Headers, changes: dict[str, Any]
) -> None:
    assert client.post("/api/jobs", json=_job(**changes), headers=employer).status_code == 201


# --- Editing and closing --------------------------------------------------------------------


def test_owner_edits_a_job(client: TestClient, employer: Headers) -> None:
    job = _create(client, employer)

    response = client.patch(
        f"/api/jobs/{job['id']}",
        json={"title": "Senior Backend Engineer", "work_mode": "Remote"},
        headers=employer,
    )

    assert response.status_code == 200
    updated = response.json()
    assert (updated["title"], updated["work_mode"]) == ("Senior Backend Engineer", "Remote")
    assert updated["company_name"] == VALID_JOB["company_name"]
    assert updated["updated_at"] > job["updated_at"]
    assert updated["created_at"] == job["created_at"]


def test_owner_closes_and_reopens_a_job(client: TestClient, employer: Headers) -> None:
    job = _create(client, employer)

    closed = client.patch(f"/api/jobs/{job['id']}", json={"status": "Closed"}, headers=employer)
    reopened = client.patch(
        f"/api/jobs/{job['id']}", json={"status": "Published"}, headers=employer
    )

    assert closed.status_code == 200
    assert closed.json()["status"] == "Closed"
    assert reopened.json()["status"] == "Published"


def test_another_employer_cannot_modify_the_job(
    client: TestClient, employer: Headers, other_employer: Headers, job_store: InMemoryJobStore
) -> None:
    job = _create(client, employer)

    for changes in ({"title": "Hijacked title"}, {"status": "Closed"}):
        response = client.patch(f"/api/jobs/{job['id']}", json=changes, headers=other_employer)
        assert response.status_code == 403
    assert job_store.jobs[0].title == VALID_JOB["title"]
    assert job_store.jobs[0].status == "Published"


def test_candidate_cannot_modify_jobs(
    client: TestClient, employer: Headers, candidate: Headers
) -> None:
    job = _create(client, employer)

    response = client.patch(f"/api/jobs/{job['id']}", json={"title": "Changed"}, headers=candidate)

    assert response.status_code == 403


def test_guest_cannot_modify_jobs(client: TestClient, employer: Headers) -> None:
    job = _create(client, employer)

    assert client.patch(f"/api/jobs/{job['id']}", json={"title": "Changed"}).status_code == 401


def test_updating_a_missing_job_returns_404(client: TestClient, employer: Headers) -> None:
    response = client.patch("/api/jobs/999", json={"title": "Changed"}, headers=employer)

    assert response.status_code == 404
    assert response.json() == {"detail": "The requested job was not found."}


@pytest.mark.parametrize(
    "changes",
    [{}, {"title": "AB"}, {"title": None}, {"status": "Archived"}, {"description": "short"}],
    ids=["empty", "short-title", "null", "unknown-status", "short-description"],
)
def test_invalid_updates_are_rejected_with_422(
    client: TestClient, employer: Headers, changes: dict[str, Any]
) -> None:
    job = _create(client, employer)

    response = client.patch(f"/api/jobs/{job['id']}", json=changes, headers=employer)

    assert response.status_code == 422


# --- Details --------------------------------------------------------------------------------


def test_anyone_can_view_a_published_job(client: TestClient, employer: Headers) -> None:
    job = _create(client, employer)

    response = client.get(f"/api/jobs/{job['id']}")

    assert response.status_code == 200
    assert response.json() == job


def test_a_stale_token_does_not_block_public_job_details(
    client: TestClient, employer: Headers
) -> None:
    job = _create(client, employer)

    response = client.get(f"/api/jobs/{job['id']}", headers={"Authorization": "Bearer expired"})

    assert response.status_code == 200


def test_closing_keeps_the_job_for_its_owner_and_hides_it_from_the_public(
    client: TestClient, employer: Headers
) -> None:
    """The M3-07 sequence: close, owner's listing shows Closed, public details 404."""
    job = _create(client, employer)
    path = f"/api/jobs/{job['id']}"

    closed = client.patch(path, json={"status": "Closed"}, headers=employer)

    assert closed.status_code == 200
    assert closed.json()["status"] == "Closed"
    listing = client.get("/api/employer/jobs", headers=employer).json()
    assert [(item["id"], item["status"]) for item in listing["items"]] == [(job["id"], "Closed")]
    assert listing["total"] == 1
    public = client.get(path)
    assert public.status_code == 404
    assert public.json() == {"detail": "The requested job was not found."}
    assert client.get("/api/jobs").json() == {"items": [], "page": 1, "page_size": 10, "total": 0}


def test_closed_job_details_are_hidden_from_everyone_but_the_owner(
    client: TestClient, employer: Headers, other_employer: Headers, candidate: Headers
) -> None:
    job = _create(client, employer)
    path = f"/api/jobs/{job['id']}"
    client.patch(path, json={"status": "Closed"}, headers=employer)

    for headers in ({}, candidate, other_employer, {"Authorization": "Bearer expired"}):
        assert client.get(path, headers=headers).status_code == 404
    owner_view = client.get(path, headers=employer)
    assert owner_view.status_code == 200
    assert owner_view.json()["status"] == "Closed"


def test_reopened_jobs_are_public_again(client: TestClient, employer: Headers) -> None:
    job = _create(client, employer)
    path = f"/api/jobs/{job['id']}"
    client.patch(path, json={"status": "Closed"}, headers=employer)

    client.patch(path, json={"status": "Published"}, headers=employer)

    assert client.get(path).status_code == 200
    assert client.get("/api/jobs").json()["total"] == 1


@pytest.mark.parametrize(
    ("job_id", "status"), [("999", 404), ("0", 422), ("abc", 422), ("2147483648", 422)]
)
def test_unknown_or_invalid_job_ids(client: TestClient, job_id: str, status: int) -> None:
    assert client.get(f"/api/jobs/{job_id}").status_code == status


# --- Search and pagination -------------------------------------------------------------------


@pytest.fixture
def catalogue(
    client: TestClient, employer: Headers, other_employer: Headers, job_store: InMemoryJobStore
) -> list[int]:
    """Five jobs created in this order (so the last is the newest); one is closed."""
    specs = [
        (
            employer,
            {"title": "Backend Engineer", "company_name": "Acme Corp", "location": "Ferrara"},
        ),
        (
            other_employer,
            {
                "title": "Data Analyst",
                "company_name": "Globex",
                "location": "Bologna",
                "work_mode": "Remote",
                "employment_type": "Part-time",
            },
        ),
        (
            employer,
            {
                "title": "Frontend Developer",
                "company_name": "ACME Labs",
                "location": "Remote EU",
                "work_mode": "Remote",
            },
        ),
        (
            other_employer,
            {
                "title": "Marketing Intern",
                "company_name": "Initech",
                "location": "Ferrara",
                "employment_type": "Internship",
                "work_mode": "On-site",
            },
        ),
        (
            employer,
            {"title": "Closed Backend Role", "company_name": "Acme Corp", "location": "Ferrara"},
        ),
    ]
    ids = [_create(client, headers, **changes)["id"] for headers, changes in specs]
    client.patch(f"/api/jobs/{ids[-1]}", json={"status": "Closed"}, headers=employer)
    return ids


def _search(client: TestClient, **params: Any) -> dict[str, Any]:
    response = client.get("/api/jobs", params=params)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def _titles(body: dict[str, Any]) -> list[str]:
    return [job["title"] for job in body["items"]]


@pytest.mark.usefixtures("catalogue")
def test_listing_shows_published_jobs_newest_first(client: TestClient) -> None:
    body = _search(client)

    assert _titles(body) == [
        "Marketing Intern",
        "Frontend Developer",
        "Data Analyst",
        "Backend Engineer",
    ]
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 4)


@pytest.mark.usefixtures("catalogue")
@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"q": "acme"}, ["Frontend Developer", "Backend Engineer"]),
        ({"q": "ENGINEER"}, ["Backend Engineer"]),
        ({"q": "  analyst "}, ["Data Analyst"]),
        ({"q": "closed"}, []),
        ({"location": "ferrara"}, ["Marketing Intern", "Backend Engineer"]),
        ({"work_mode": "Remote"}, ["Frontend Developer", "Data Analyst"]),
        ({"employment_type": "Internship"}, ["Marketing Intern"]),
        ({"q": "acme", "work_mode": "Remote"}, ["Frontend Developer"]),
        (
            {"q": "acme", "location": "ferrara", "employment_type": "Full-time"},
            ["Backend Engineer"],
        ),
        (
            {"q": "", "location": ""},
            ["Marketing Intern", "Frontend Developer", "Data Analyst", "Backend Engineer"],
        ),
        ({"q": "nothing matches"}, []),
    ],
)
def test_search_combines_case_insensitive_filters(
    client: TestClient, params: dict[str, str], expected: list[str]
) -> None:
    body = _search(client, **params)

    assert _titles(body) == expected
    assert body["total"] == len(expected)


@pytest.mark.usefixtures("catalogue")
def test_pages_split_results_without_gaps_or_duplicates(client: TestClient) -> None:
    first = _search(client, page=1, page_size=3)
    second = _search(client, page=2, page_size=3)
    beyond = _search(client, page=3, page_size=3)

    assert _titles(first) + _titles(second) == _titles(_search(client))
    assert (first["total"], second["total"]) == (4, 4)
    assert (second["page"], second["page_size"]) == (2, 3)
    assert beyond["items"] == []


@pytest.mark.parametrize(
    "params",
    [
        {"page": 0},
        {"page": -1},
        {"page": "first"},
        {"page": 2_147_483_648},
        {"page_size": 0},
        {"page_size": 101},
        {"page_size": "ten"},
        {"work_mode": "Anywhere"},
        {"employment_type": "full-time"},
        {"q": "x" * 201},
    ],
)
def test_invalid_search_parameters_are_rejected_with_422(
    client: TestClient, params: dict[str, Any]
) -> None:
    assert client.get("/api/jobs", params=params).status_code == 422


# --- Employer listings ----------------------------------------------------------------------


@pytest.mark.usefixtures("catalogue")
def test_employer_lists_own_jobs_including_closed(client: TestClient, employer: Headers) -> None:
    response = client.get("/api/employer/jobs", headers=employer)

    assert response.status_code == 200
    body = response.json()
    assert _titles(body) == ["Closed Backend Role", "Frontend Developer", "Backend Engineer"]
    assert [job["status"] for job in body["items"]] == ["Closed", "Published", "Published"]
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 3)


@pytest.mark.usefixtures("catalogue")
def test_employer_listing_is_paginated(client: TestClient, employer: Headers) -> None:
    response = client.get(
        "/api/employer/jobs", params={"page": 2, "page_size": 2}, headers=employer
    )

    assert _titles(response.json()) == ["Backend Engineer"]
    assert response.json()["total"] == 3


def test_candidates_have_no_employer_listing(client: TestClient, candidate: Headers) -> None:
    assert client.get("/api/employer/jobs", headers=candidate).status_code == 403


def test_guests_have_no_employer_listing(client: TestClient) -> None:
    assert client.get("/api/employer/jobs").status_code == 401


def test_job_endpoints_are_documented(client: TestClient) -> None:
    paths = client.get("/api/openapi.json").json()["paths"]

    assert set(paths["/api/jobs"]) == {"get", "post"}
    assert set(paths["/api/jobs/{job_id}"]) == {"get", "patch"}
    assert set(paths["/api/jobs"]["post"]["responses"]) >= {"201", "401", "403", "422"}
    assert set(paths["/api/jobs/{job_id}"]["patch"]["responses"]) >= {"200", "401", "403", "404"}
    assert "/api/employer/jobs" in paths
