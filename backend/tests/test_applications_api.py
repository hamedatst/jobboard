"""API tests for application submission, tracking, employer review, and status updates.

Applications, jobs, and accounts are served from memory; SQL behaviour is covered by
``test_application_repository.py`` and ``tests/integration/test_applications.py``.
"""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.domain.enums import UserRole
from tests.support import InMemoryApplicationStore, LogIn, RegisterUser

pytestmark = pytest.mark.usefixtures("application_store")

JOB: dict[str, Any] = {
    "title": "Backend Engineer",
    "company_name": "Acme Corp",
    "description": "Build and maintain the services behind our recruitment platform.",
    "location": "Ferrara",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}
COVER_LETTER = "I have five years of experience with Python and PostgreSQL."
APPLICATION_FIELDS = {
    "id",
    "job_id",
    "candidate_id",
    "cover_letter",
    "resume_url",
    "status",
    "created_at",
    "updated_at",
}

Headers = dict[str, str]
AuthFor = Callable[..., Headers]


@pytest.fixture
def auth_for(register_user: RegisterUser, log_in: LogIn) -> AuthFor:
    """Register an account (once) and return its Authorization header."""
    registered: set[str] = set()

    def headers(email: str, role: UserRole) -> Headers:
        if email not in registered:
            register_user(email, role=role)
            registered.add(email)
        return {"Authorization": f"Bearer {log_in(email)}"}

    return headers


@pytest.fixture
def employer(auth_for: AuthFor) -> Headers:
    return auth_for("employer@example.com", UserRole.EMPLOYER)


@pytest.fixture
def other_employer(auth_for: AuthFor) -> Headers:
    return auth_for("other-employer@example.com", UserRole.EMPLOYER)


@pytest.fixture
def candidate(auth_for: AuthFor) -> Headers:
    return auth_for("candidate@example.com", UserRole.CANDIDATE)


@pytest.fixture
def other_candidate(auth_for: AuthFor) -> Headers:
    return auth_for("other-candidate@example.com", UserRole.CANDIDATE)


def _create_job(client: TestClient, headers: Headers, **changes: Any) -> int:
    response = client.post("/api/jobs", json={**JOB, **changes}, headers=headers)
    assert response.status_code == 201, response.text
    job_id: int = response.json()["id"]
    return job_id


@pytest.fixture
def job_id(client: TestClient, employer: Headers) -> int:
    return _create_job(client, employer)


def _apply(client: TestClient, job_id: int, headers: Headers, **body: Any) -> dict[str, Any]:
    response = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": COVER_LETTER, **body},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    application: dict[str, Any] = response.json()
    return application


def _close(client: TestClient, job_id: int, headers: Headers) -> None:
    response = client.patch(f"/api/jobs/{job_id}", json={"status": "Closed"}, headers=headers)
    assert response.status_code == 200


# --- Submission -----------------------------------------------------------------------------


def test_candidate_applies_for_a_published_job(
    client: TestClient, job_id: int, candidate: Headers
) -> None:
    response = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": f"  {COVER_LETTER}  "},
        headers=candidate,
    )

    assert response.status_code == 201
    application = response.json()
    assert set(application) == APPLICATION_FIELDS
    assert application["job_id"] == job_id
    assert application["candidate_id"] == client.get("/api/auth/me", headers=candidate).json()["id"]
    assert application["cover_letter"] == COVER_LETTER
    assert application["resume_url"] is None
    assert application["status"] == "Submitted"
    assert application["created_at"] == application["updated_at"]


def test_the_resume_url_is_stored_as_submitted(
    client: TestClient, job_id: int, candidate: Headers
) -> None:
    application = _apply(client, job_id, candidate, resume_url=" https://example.com/cv.pdf ")

    assert application["resume_url"] == "https://example.com/cv.pdf"


def test_a_null_resume_url_is_accepted(client: TestClient, job_id: int, candidate: Headers) -> None:
    assert _apply(client, job_id, candidate, resume_url=None)["resume_url"] is None


def test_new_applications_start_as_submitted_whatever_status_is_sent(
    client: TestClient, job_id: int, candidate: Headers
) -> None:
    assert _apply(client, job_id, candidate, status="Reviewed")["status"] == "Submitted"


def test_a_candidate_cannot_apply_twice_for_the_same_job(
    client: TestClient, job_id: int, candidate: Headers, application_store: InMemoryApplicationStore
) -> None:
    _apply(client, job_id, candidate)

    response = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": "A different and equally long cover letter."},
        headers=candidate,
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "You have already applied for this job."}
    assert len(application_store.applications) == 1


def test_candidates_apply_independently(
    client: TestClient,
    employer: Headers,
    job_id: int,
    candidate: Headers,
    other_candidate: Headers,
) -> None:
    second_job = _create_job(client, employer, title="Data Analyst")

    _apply(client, job_id, candidate)
    _apply(client, job_id, other_candidate)
    _apply(client, second_job, candidate)


def test_employers_cannot_apply(
    client: TestClient, job_id: int, employer: Headers, other_employer: Headers
) -> None:
    for headers in (employer, other_employer):
        response = client.post(
            f"/api/jobs/{job_id}/applications", json={"cover_letter": COVER_LETTER}, headers=headers
        )
        assert response.status_code == 403


def test_guests_cannot_apply(client: TestClient, job_id: int) -> None:
    response = client.post(f"/api/jobs/{job_id}/applications", json={"cover_letter": COVER_LETTER})

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_closed_jobs_do_not_accept_applications(
    client: TestClient,
    job_id: int,
    employer: Headers,
    candidate: Headers,
    application_store: InMemoryApplicationStore,
) -> None:
    _close(client, job_id, employer)

    response = client.post(
        f"/api/jobs/{job_id}/applications", json={"cover_letter": COVER_LETTER}, headers=candidate
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "This job is closed and no longer accepts applications."}
    assert application_store.applications == []


def test_reopened_jobs_accept_applications_again(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers
) -> None:
    _close(client, job_id, employer)
    client.patch(f"/api/jobs/{job_id}", json={"status": "Published"}, headers=employer)

    _apply(client, job_id, candidate)


@pytest.mark.parametrize(("job_path", "status"), [("999", 404), ("0", 422), ("abc", 422)])
def test_applying_to_unknown_or_invalid_jobs(
    client: TestClient, candidate: Headers, job_path: str, status: int
) -> None:
    response = client.post(
        f"/api/jobs/{job_path}/applications", json={"cover_letter": COVER_LETTER}, headers=candidate
    )

    assert response.status_code == status


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"cover_letter": "x" * 19}, "cover_letter"),
        ({"cover_letter": "x" * 1001}, "cover_letter"),
        ({"cover_letter": f"   {'x' * 19}   "}, "cover_letter"),
        ({"cover_letter": 12345678901234567890}, "cover_letter"),
        ({}, "cover_letter"),
        ({"cover_letter": COVER_LETTER, "resume_url": "ftp://example.com/cv.pdf"}, "resume_url"),
        ({"cover_letter": COVER_LETTER, "resume_url": "javascript:alert(1)"}, "resume_url"),
        ({"cover_letter": COVER_LETTER, "resume_url": "example.com/cv.pdf"}, "resume_url"),
        ({"cover_letter": COVER_LETTER, "resume_url": "/files/cv.pdf"}, "resume_url"),
        ({"cover_letter": COVER_LETTER, "resume_url": ""}, "resume_url"),
        ({"cover_letter": COVER_LETTER, "resume_url": "https://example.com/my cv"}, "resume_url"),
        ({"cover_letter": COVER_LETTER, "resume_url": "https://"}, "resume_url"),
        (
            {"cover_letter": COVER_LETTER, "resume_url": "https://example.com/" + "a" * 2030},
            "resume_url",
        ),
        ({"cover_letter": COVER_LETTER, "resume_url": 42}, "resume_url"),
    ],
)
def test_invalid_applications_are_rejected_with_422(
    client: TestClient,
    job_id: int,
    candidate: Headers,
    body: dict[str, Any],
    field: str,
    application_store: InMemoryApplicationStore,
) -> None:
    response = client.post(f"/api/jobs/{job_id}/applications", json=body, headers=candidate)

    assert response.status_code == 422
    assert [error["loc"] for error in response.json()["detail"]] == [["body", field]]
    assert "input" not in response.text
    assert application_store.applications == []


@pytest.mark.parametrize(
    "body",
    [
        {"cover_letter": "x" * 20},
        {"cover_letter": "x" * 1000},
        {"cover_letter": "🙂" * 20},
        {"cover_letter": COVER_LETTER, "resume_url": "http://example.com"},
        {"cover_letter": COVER_LETTER, "resume_url": "https://cv.example.org/a?b=c#d"},
    ],
)
def test_boundary_values_are_accepted(
    client: TestClient, job_id: int, candidate: Headers, body: dict[str, Any]
) -> None:
    response = client.post(f"/api/jobs/{job_id}/applications", json=body, headers=candidate)

    assert response.status_code == 201


# --- Candidate tracking ---------------------------------------------------------------------


def test_candidates_see_their_applications_newest_first(
    client: TestClient,
    employer: Headers,
    job_id: int,
    candidate: Headers,
    other_candidate: Headers,
) -> None:
    second_job = _create_job(client, employer, title="Data Analyst", company_name="Globex")
    first = _apply(client, job_id, candidate)
    second = _apply(client, second_job, candidate)
    _apply(client, job_id, other_candidate)

    response = client.get("/api/me/applications", headers=candidate)

    assert response.status_code == 200
    body = response.json()
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 2)
    assert [item["id"] for item in body["items"]] == [second["id"], first["id"]]
    latest = body["items"][0]
    assert set(latest) == APPLICATION_FIELDS | {"job_title", "job_company_name", "job_status"}
    assert (latest["job_title"], latest["job_company_name"], latest["job_status"]) == (
        "Data Analyst",
        "Globex",
        "Published",
    )
    assert latest["status"] == "Submitted"
    assert latest["created_at"] == second["created_at"]


def test_candidate_applications_are_paginated(
    client: TestClient, employer: Headers, candidate: Headers
) -> None:
    job_ids = [_create_job(client, employer, title=f"Job number {index}") for index in range(3)]
    for job in job_ids:
        _apply(client, job, candidate)

    first = client.get("/api/me/applications", params={"page_size": 2}, headers=candidate).json()
    second = client.get(
        "/api/me/applications", params={"page": 2, "page_size": 2}, headers=candidate
    ).json()

    assert [item["job_id"] for item in first["items"] + second["items"]] == job_ids[::-1]
    assert (second["page"], second["page_size"], second["total"]) == (2, 2, 3)


def test_applications_to_closed_jobs_stay_in_the_candidate_list(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers
) -> None:
    application = _apply(client, job_id, candidate)
    _close(client, job_id, employer)

    items = client.get("/api/me/applications", headers=candidate).json()["items"]

    assert [(item["id"], item["job_status"]) for item in items] == [(application["id"], "Closed")]


def test_only_candidates_have_an_application_list(client: TestClient, employer: Headers) -> None:
    assert client.get("/api/me/applications", headers=employer).status_code == 403
    assert client.get("/api/me/applications").status_code == 401


@pytest.mark.parametrize("params", [{"page": 0}, {"page_size": 0}, {"page_size": 101}])
def test_invalid_pagination_is_rejected(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers, params: dict[str, int]
) -> None:
    assert client.get("/api/me/applications", params=params, headers=candidate).status_code == 422
    path = f"/api/jobs/{job_id}/applications"
    assert client.get(path, params=params, headers=employer).status_code == 422


# --- Employer review ------------------------------------------------------------------------


def test_employers_see_the_applicants_of_their_job(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers, other_candidate: Headers
) -> None:
    first = _apply(client, job_id, candidate, resume_url="https://example.com/cv.pdf")
    second = _apply(client, job_id, other_candidate)

    response = client.get(f"/api/jobs/{job_id}/applications", headers=employer)

    assert response.status_code == 200
    body = response.json()
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 2)
    assert [item["id"] for item in body["items"]] == [second["id"], first["id"]]
    applicant = body["items"][1]
    assert set(applicant) == APPLICATION_FIELDS | {"candidate_email"}
    assert applicant["candidate_email"] == "candidate@example.com"
    assert applicant["cover_letter"] == COVER_LETTER
    assert applicant["resume_url"] == "https://example.com/cv.pdf"
    assert "password" not in response.text


def test_applicants_of_closed_jobs_remain_available(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers
) -> None:
    application = _apply(client, job_id, candidate)
    _close(client, job_id, employer)

    items = client.get(f"/api/jobs/{job_id}/applications", headers=employer).json()["items"]

    assert [item["id"] for item in items] == [application["id"]]


def test_applicants_are_private_to_the_job_owner(
    client: TestClient,
    job_id: int,
    other_employer: Headers,
    candidate: Headers,
) -> None:
    _apply(client, job_id, candidate)
    path = f"/api/jobs/{job_id}/applications"

    assert client.get(path, headers=other_employer).status_code == 403
    assert client.get(path, headers=candidate).status_code == 403
    assert client.get(path).status_code == 401


def test_applicants_of_an_unknown_job(client: TestClient, employer: Headers) -> None:
    assert client.get("/api/jobs/999/applications", headers=employer).status_code == 404


def test_an_employer_without_applicants_sees_an_empty_list(
    client: TestClient, job_id: int, employer: Headers
) -> None:
    body = client.get(f"/api/jobs/{job_id}/applications", headers=employer).json()

    assert body == {"items": [], "page": 1, "page_size": 10, "total": 0}


# --- Status updates -------------------------------------------------------------------------


def test_the_owner_marks_an_application_as_reviewed_and_the_candidate_sees_it(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers
) -> None:
    application = _apply(client, job_id, candidate)

    response = client.patch(
        f"/api/applications/{application['id']}/status",
        json={"status": "Reviewed"},
        headers=employer,
    )

    assert response.status_code == 200
    updated = response.json()
    assert set(updated) == APPLICATION_FIELDS
    assert updated["status"] == "Reviewed"
    assert updated["updated_at"] > application["updated_at"]
    assert updated["created_at"] == application["created_at"]
    candidate_view = client.get("/api/me/applications", headers=candidate).json()["items"][0]
    assert candidate_view["status"] == "Reviewed"


@pytest.mark.parametrize(
    "statuses", [["Rejected"], ["Reviewed", "Submitted"], ["Rejected", "Reviewed"]]
)
def test_the_owner_may_set_any_status(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers, statuses: list[str]
) -> None:
    application = _apply(client, job_id, candidate)

    for status in statuses:
        response = client.patch(
            f"/api/applications/{application['id']}/status",
            json={"status": status},
            headers=employer,
        )
        assert response.json()["status"] == status


def test_status_updates_change_nothing_else(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers
) -> None:
    application = _apply(client, job_id, candidate)

    updated = client.patch(
        f"/api/applications/{application['id']}/status",
        json={"status": "Rejected", "cover_letter": "Changed by the employer, not allowed."},
        headers=employer,
    ).json()

    assert updated["cover_letter"] == COVER_LETTER
    assert updated["job_id"] == application["job_id"]


def test_applications_of_closed_jobs_can_still_be_reviewed(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers
) -> None:
    application = _apply(client, job_id, candidate)
    _close(client, job_id, employer)

    response = client.patch(
        f"/api/applications/{application['id']}/status",
        json={"status": "Reviewed"},
        headers=employer,
    )

    assert response.status_code == 200


def test_only_the_job_owner_may_change_a_status(
    client: TestClient,
    job_id: int,
    other_employer: Headers,
    candidate: Headers,
    application_store: InMemoryApplicationStore,
) -> None:
    application = _apply(client, job_id, candidate)
    path = f"/api/applications/{application['id']}/status"

    assert (
        client.patch(path, json={"status": "Reviewed"}, headers=other_employer).status_code == 403
    )
    assert client.patch(path, json={"status": "Reviewed"}, headers=candidate).status_code == 403
    assert client.patch(path, json={"status": "Reviewed"}).status_code == 401
    assert application_store.applications[0].status == "Submitted"


def test_updating_an_unknown_application_returns_404(client: TestClient, employer: Headers) -> None:
    response = client.patch(
        "/api/applications/999/status", json={"status": "Reviewed"}, headers=employer
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "The requested application was not found."}


@pytest.mark.parametrize(
    "body", [{}, {"status": "Accepted"}, {"status": "reviewed"}, {"status": None}]
)
def test_invalid_statuses_are_rejected_with_422(
    client: TestClient, job_id: int, employer: Headers, candidate: Headers, body: dict[str, Any]
) -> None:
    application = _apply(client, job_id, candidate)

    response = client.patch(
        f"/api/applications/{application['id']}/status", json=body, headers=employer
    )

    assert response.status_code == 422


def test_application_endpoints_are_documented(client: TestClient) -> None:
    paths = client.get("/api/openapi.json").json()["paths"]

    assert set(paths["/api/jobs/{job_id}/applications"]) == {"get", "post"}
    assert set(paths["/api/jobs/{job_id}/applications"]["post"]["responses"]) >= {
        "201",
        "401",
        "403",
        "404",
        "409",
        "422",
    }
    assert set(paths["/api/me/applications"]) == {"get"}
    assert set(paths["/api/applications/{application_id}/status"]) == {"patch"}
