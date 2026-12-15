"""The SRS evaluation scenarios as executable checks, shared by three test targets.

Every scenario uses only the public HTTP API through ``stack.client`` and creates its own
uniquely named accounts and jobs, so the same code runs:

- in memory, on every test run: ``tests/test_evaluation_scenarios.py``;
- against PostgreSQL, with ``TEST_DATABASE_URL``:
  ``tests/integration/test_evaluation_scenarios.py``;
- against the running Docker Compose stack, with ``E2E_BASE_URL``: ``tests/e2e/test_live_stack.py``.

A target supplies the client and three operations: restarting the backend, and stopping and
starting the database (a temporary outage).
"""

import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol
from uuid import uuid4

import httpx2

PASSWORD = "correct horse battery"
COVER_LETTER = "I have five years of experience building Python and PostgreSQL services."
RESUME_URL = "https://example.com/cv/ada-lovelace.pdf"
JOB_DESCRIPTION = (
    "Build and maintain the services behind our recruitment platform with a small team."
)
# Words that error responses must never contain (driver, SQL, and connection details).
SENSITIVE_WORDS = ("psycopg", "sqlalchemy", "postgresql://", "traceback", "select ", "password")
HEALTH_TIMEOUT_SECONDS = 120.0


class Stack(Protocol):
    """A running JobBoard API that scenarios can talk to and disturb."""

    @property
    def client(self) -> httpx2.Client: ...

    def restart_backend(self) -> None:
        """Restart the API process; returns once it serves requests again."""

    def stop_database(self) -> None:
        """Make PostgreSQL unavailable to the API."""

    def start_database(self) -> None:
        """Make PostgreSQL available again."""


Scenario = Callable[[Stack], None]


@dataclass(frozen=True, slots=True)
class Account:
    id: int
    email: str
    role: str
    headers: dict[str, str]


def unique_token() -> str:
    """A word that appears in no other record, so scenarios also work on a non-empty database."""
    return f"t{uuid4().hex[:10]}"


def create_account(stack: Stack, role: str) -> Account:
    email = f"{role.lower()}-{unique_token()}@example.com"
    registered = stack.client.post(
        "/api/auth/register", json={"email": email, "password": PASSWORD, "role": role}
    )
    assert registered.status_code == 201, registered.text
    logged_in = stack.client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert logged_in.status_code == 200, logged_in.text
    token = logged_in.json()["access_token"]
    return Account(
        id=registered.json()["id"],
        email=email,
        role=role,
        headers={"Authorization": f"Bearer {token}"},
    )


def job_body(token: str, **overrides: str) -> dict[str, str]:
    return {
        "title": f"Platform Engineer {token}",
        "company_name": f"Acme {token}",
        "description": JOB_DESCRIPTION,
        "location": "Ferrara",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
        **overrides,
    }


def publish_job(stack: Stack, employer: Account, **overrides: str) -> dict[str, Any]:
    response = stack.client.post(
        "/api/jobs", json=job_body(unique_token(), **overrides), headers=employer.headers
    )
    assert response.status_code == 201, response.text
    job: dict[str, Any] = response.json()
    return job


def apply(stack: Stack, candidate: Account, job_id: int, **body: Any) -> httpx2.Response:
    return stack.client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": COVER_LETTER, **body},
        headers=candidate.headers,
    )


def submit_application(stack: Stack, candidate: Account, job_id: int) -> dict[str, Any]:
    response = apply(stack, candidate, job_id, resume_url=RESUME_URL)
    assert response.status_code == 201, response.text
    application: dict[str, Any] = response.json()
    return application


def search(stack: Stack, **params: str | int) -> dict[str, Any]:
    response = stack.client.get("/api/jobs", params=params)
    assert response.status_code == 200, response.text
    page: dict[str, Any] = response.json()
    return page


def my_applications(stack: Stack, candidate: Account) -> list[dict[str, Any]]:
    response = stack.client.get(
        "/api/me/applications", params={"page_size": 100}, headers=candidate.headers
    )
    assert response.status_code == 200, response.text
    items: list[dict[str, Any]] = response.json()["items"]
    return items


def titles(page: dict[str, Any]) -> list[str]:
    return [item["title"] for item in page["items"]]


def assert_timestamp_with_timezone(value: str) -> None:
    assert datetime.fromisoformat(value).tzinfo is not None, value


def assert_no_sensitive_details(response: httpx2.Response) -> None:
    text = response.text.lower()
    for word in SENSITIVE_WORDS:
        assert word not in text, f"{word!r} leaked in HTTP {response.status_code}: {text}"


def wait_for_health(stack: Stack, expected_status: int) -> None:
    """Poll the health endpoint until it answers ``expected_status`` (e.g. during restarts)."""
    deadline = time.monotonic() + HEALTH_TIMEOUT_SECONDS
    observed = "no response"
    while True:
        try:
            response = stack.client.get("/api/health")
            if response.status_code == expected_status:
                return
            observed = f"HTTP {response.status_code}"
        except httpx2.TransportError as error:
            observed = type(error).__name__
        assert time.monotonic() < deadline, f"health never returned {expected_status}: {observed}"
        time.sleep(1)


@contextmanager
def database_outage(stack: Stack) -> Iterator[None]:
    """Stop the database for the duration of the block; always start it again."""
    stack.stop_database()
    try:
        yield
    finally:
        stack.start_database()


# --- Scenarios (one per SRS evaluation scenario, plus health and outage recovery) ---


def candidate_and_employer_register_and_log_in(stack: Stack) -> None:
    for role in ("Candidate", "Employer"):
        account = create_account(stack, role)

        me = stack.client.get("/api/auth/me", headers=account.headers)

        assert me.status_code == 200
        assert me.json() == {"id": account.id, "email": account.email, "role": role}
        wrong = stack.client.post(
            "/api/auth/login", json={"email": account.email, "password": "wrong password"}
        )
        assert wrong.status_code == 401
        duplicate = stack.client.post(
            "/api/auth/register",
            json={"email": account.email.upper(), "password": PASSWORD, "role": role},
        )
        assert duplicate.status_code == 409


def employer_publishes_a_valid_job(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    token = unique_token()

    response = stack.client.post("/api/jobs", json=job_body(token), headers=employer.headers)

    assert response.status_code == 201, response.text
    job = response.json()
    assert job["status"] == "Published"
    assert job["employer_id"] == employer.id
    assert {key: job[key] for key in job_body(token)} == job_body(token)
    assert_timestamp_with_timezone(job["created_at"])
    assert_timestamp_with_timezone(job["updated_at"])
    assert stack.client.get(f"/api/jobs/{job['id']}").json() == job
    own = stack.client.get(
        "/api/employer/jobs", params={"page_size": 100}, headers=employer.headers
    )
    assert job["id"] in [item["id"] for item in own.json()["items"]]
    invalid = stack.client.post(
        "/api/jobs", json=job_body(token, title="QA"), headers=employer.headers
    )
    assert invalid.status_code == 422


def public_users_find_the_job_with_search_and_filters(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    token = unique_token()
    for body in (
        job_body(token),
        job_body(
            token,
            title=f"Data Analyst {token}",
            company_name=f"Globex {token}",
            location="Bologna",
            work_mode="Remote",
            employment_type="Part-time",
        ),
    ):
        created = stack.client.post("/api/jobs", json=body, headers=employer.headers)
        assert created.status_code == 201, created.text
    engineer, analyst = f"Platform Engineer {token}", f"Data Analyst {token}"

    everything = search(stack, q=token.upper())
    assert titles(everything) == [analyst, engineer]  # newest first
    assert (everything["page"], everything["page_size"], everything["total"]) == (1, 10, 2)
    assert titles(search(stack, q=f"platform engineer {token}")) == [engineer]
    assert titles(search(stack, q=f"GLOBEX {token}")) == [analyst]
    assert titles(search(stack, q=token, location="bologna")) == [analyst]
    assert titles(search(stack, q=token, work_mode="Hybrid")) == [engineer]
    assert titles(search(stack, q=token, employment_type="Part-time")) == [analyst]
    assert titles(search(stack, q=token, work_mode="Remote", employment_type="Full-time")) == []
    first = search(stack, q=token, page=1, page_size=1)
    second = search(stack, q=token, page=2, page_size=1)
    assert (titles(first), titles(second), first["total"]) == ([analyst], [engineer], 2)
    assert stack.client.get("/api/jobs", params={"page": 0}).status_code == 422


def candidate_submits_an_application(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    candidate = create_account(stack, "Candidate")
    job = publish_job(stack, employer)

    response = apply(stack, candidate, job["id"], resume_url=RESUME_URL)

    assert response.status_code == 201, response.text
    application = response.json()
    assert {key: application[key] for key in ("job_id", "candidate_id", "status")} == {
        "job_id": job["id"],
        "candidate_id": candidate.id,
        "status": "Submitted",
    }
    assert (application["cover_letter"], application["resume_url"]) == (COVER_LETTER, RESUME_URL)
    assert_timestamp_with_timezone(application["created_at"])
    [listed] = my_applications(stack, candidate)
    assert (listed["id"], listed["job_title"], listed["status"]) == (
        application["id"],
        job["title"],
        "Submitted",
    )
    for invalid in ({"cover_letter": "Too short"}, {"resume_url": "ftp://example.com/cv"}):
        rejected = apply(stack, candidate, publish_job(stack, employer)["id"], **invalid)
        assert rejected.status_code == 422, invalid


def application_survives_a_backend_restart(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    candidate = create_account(stack, "Candidate")
    job = publish_job(stack, employer)
    application = submit_application(stack, candidate, job["id"])

    stack.restart_backend()

    assert [item["id"] for item in my_applications(stack, candidate)] == [application["id"]]
    assert stack.client.get(f"/api/jobs/{job['id']}").status_code == 200


def duplicate_application_is_rejected(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    candidate = create_account(stack, "Candidate")
    job = publish_job(stack, employer)
    submit_application(stack, candidate, job["id"])

    duplicate = apply(stack, candidate, job["id"])

    assert duplicate.status_code == 409
    assert len(my_applications(stack, candidate)) == 1


def candidate_cannot_publish_jobs(stack: Stack) -> None:
    candidate = create_account(stack, "Candidate")
    token = unique_token()

    as_candidate = stack.client.post("/api/jobs", json=job_body(token), headers=candidate.headers)
    as_guest = stack.client.post("/api/jobs", json=job_body(token))

    assert (as_candidate.status_code, as_guest.status_code) == (403, 401)
    assert search(stack, q=token)["total"] == 0
    assert stack.client.get("/api/employer/jobs", headers=candidate.headers).status_code == 403


def employer_cannot_modify_another_employers_job(stack: Stack) -> None:
    owner = create_account(stack, "Employer")
    other = create_account(stack, "Employer")
    job = publish_job(stack, owner)

    for change in ({"title": "Taken over"}, {"status": "Closed"}):
        response = stack.client.patch(f"/api/jobs/{job['id']}", json=change, headers=other.headers)
        assert response.status_code == 403, change

    assert stack.client.get(f"/api/jobs/{job['id']}").json() == job
    applicants = stack.client.get(f"/api/jobs/{job['id']}/applications", headers=other.headers)
    assert applicants.status_code == 403
    own_change = stack.client.patch(
        f"/api/jobs/{job['id']}", json={"title": "Senior Platform Engineer"}, headers=owner.headers
    )
    assert own_change.status_code == 200


def employer_views_applicants_and_marks_one_reviewed(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    other_employer = create_account(stack, "Employer")
    candidate = create_account(stack, "Candidate")
    job = publish_job(stack, employer)
    application = submit_application(stack, candidate, job["id"])

    applicants = stack.client.get(f"/api/jobs/{job['id']}/applications", headers=employer.headers)

    assert applicants.status_code == 200
    [applicant] = applicants.json()["items"]
    assert {
        key: applicant[key] for key in ("id", "candidate_email", "cover_letter", "resume_url")
    } == {
        "id": application["id"],
        "candidate_email": candidate.email,
        "cover_letter": COVER_LETTER,
        "resume_url": RESUME_URL,
    }
    path = f"/api/applications/{application['id']}/status"
    refused = stack.client.patch(path, json={"status": "Rejected"}, headers=other_employer.headers)
    assert refused.status_code == 403
    reviewed = stack.client.patch(path, json={"status": "Reviewed"}, headers=employer.headers)
    assert reviewed.status_code == 200, reviewed.text
    assert (reviewed.json()["id"], reviewed.json()["status"]) == (application["id"], "Reviewed")


def candidate_sees_the_updated_status(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    candidate = create_account(stack, "Candidate")
    job = publish_job(stack, employer)
    application = submit_application(stack, candidate, job["id"])
    path = f"/api/applications/{application['id']}/status"
    reviewed = stack.client.patch(path, json={"status": "Reviewed"}, headers=employer.headers)
    assert reviewed.status_code == 200, reviewed.text

    [listed] = my_applications(stack, candidate)

    assert (listed["id"], listed["status"]) == (application["id"], "Reviewed")
    own_change = stack.client.patch(path, json={"status": "Submitted"}, headers=candidate.headers)
    assert own_change.status_code == 403
    assert my_applications(stack, candidate)[0]["status"] == "Reviewed"


def closed_job_no_longer_accepts_applications(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    early, late = create_account(stack, "Candidate"), create_account(stack, "Candidate")
    job = publish_job(stack, employer)
    application = submit_application(stack, early, job["id"])

    closed = stack.client.patch(
        f"/api/jobs/{job['id']}", json={"status": "Closed"}, headers=employer.headers
    )

    assert (closed.status_code, closed.json()["status"]) == (200, "Closed")
    assert apply(stack, late, job["id"]).status_code == 409
    assert search(stack, q=job["title"])["total"] == 0
    assert stack.client.get(f"/api/jobs/{job['id']}").status_code == 404
    applicants = stack.client.get(f"/api/jobs/{job['id']}/applications", headers=employer.headers)
    assert [item["id"] for item in applicants.json()["items"]] == [application["id"]]
    [kept] = my_applications(stack, early)
    assert (kept["id"], kept["job_status"]) == (application["id"], "Closed")


def health_reports_backend_and_database_available(stack: Stack) -> None:
    response = stack.client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def operations_recover_after_a_database_outage(stack: Stack) -> None:
    employer = create_account(stack, "Employer")
    candidate = create_account(stack, "Candidate")
    job = publish_job(stack, employer)
    application = submit_application(stack, candidate, job["id"])

    with database_outage(stack):
        wait_for_health(stack, 503)
        during = [
            stack.client.get("/api/me/applications", headers=candidate.headers),
            stack.client.get("/api/jobs", params={"q": job["title"]}),
            stack.client.post(
                "/api/auth/login", json={"email": candidate.email, "password": PASSWORD}
            ),
        ]
        assert [response.status_code for response in during] == [503, 503, 503]
        for response in during:
            assert_no_sensitive_details(response)

    wait_for_health(stack, 200)
    assert [item["id"] for item in my_applications(stack, candidate)] == [application["id"]]
    assert search(stack, q=job["title"])["total"] == 1
    later_job = publish_job(stack, employer)
    assert submit_application(stack, candidate, later_job["id"])["status"] == "Submitted"


SCENARIOS: tuple[Scenario, ...] = (
    candidate_and_employer_register_and_log_in,
    employer_publishes_a_valid_job,
    public_users_find_the_job_with_search_and_filters,
    candidate_submits_an_application,
    application_survives_a_backend_restart,
    duplicate_application_is_rejected,
    candidate_cannot_publish_jobs,
    employer_cannot_modify_another_employers_job,
    employer_views_applicants_and_marks_one_reviewed,
    candidate_sees_the_updated_status,
    closed_job_no_longer_accepts_applications,
    health_reports_backend_and_database_available,
    operations_recover_after_a_database_outage,
)
