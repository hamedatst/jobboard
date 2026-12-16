"""PostgreSQL integration tests for applications: constraints, joins, retention, persistence."""

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import Application
from app.domain.applications import ApplicationDraft
from app.domain.errors import ApplicationAlreadyExistsError
from app.main import create_app
from app.repositories.application_repository import ApplicationRepository
from tests.support import fast_password_hasher

pytestmark = pytest.mark.integration

PASSWORD = "correct horse battery"
COVER_LETTER = "I have five years of experience with Python and PostgreSQL."
JOB = {
    "title": "Backend Engineer",
    "company_name": "Acme Corp",
    "description": "Build and maintain the services behind our recruitment platform.",
    "location": "Ferrara",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}


@pytest.fixture
def client(
    migrated_engine: Engine, db_session: Session, integration_settings: Settings
) -> Iterator[TestClient]:
    app = create_app(integration_settings, password_hasher=fast_password_hasher())
    with TestClient(app) as test_client:
        yield test_client


def _headers(client: TestClient, email: str, role: str) -> dict[str, str]:
    client.post("/api/auth/register", json={"email": email, "password": PASSWORD, "role": role})
    token = client.post("/api/auth/login", json={"email": email, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


def _job(client: TestClient, headers: dict[str, str]) -> int:
    response = client.post("/api/jobs", json=JOB, headers=headers)
    assert response.status_code == 201, response.text
    job_id: int = response.json()["id"]
    return job_id


def _apply(client: TestClient, job_id: int, headers: dict[str, str], **body: Any) -> Any:
    return client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": COVER_LETTER, **body},
        headers=headers,
    )


def test_review_flow_against_postgresql(client: TestClient) -> None:
    employer = _headers(client, "employer@example.com", "Employer")
    candidate = _headers(client, "candidate@example.com", "Candidate")
    job_id = _job(client, employer)

    created = _apply(client, job_id, candidate, resume_url="https://example.com/cv.pdf")
    duplicate = _apply(client, job_id, candidate)
    applicants = client.get(f"/api/jobs/{job_id}/applications", headers=employer).json()
    reviewed = client.patch(
        f"/api/applications/{created.json()['id']}/status",
        json={"status": "Reviewed"},
        headers=employer,
    )
    mine = client.get("/api/me/applications", headers=candidate).json()

    assert created.status_code == 201
    assert created.json()["status"] == "Submitted"
    assert duplicate.status_code == 409
    assert [item["candidate_email"] for item in applicants["items"]] == ["candidate@example.com"]
    assert applicants["items"][0]["resume_url"] == "https://example.com/cv.pdf"
    assert reviewed.json()["status"] == "Reviewed"
    assert reviewed.json()["updated_at"] > created.json()["updated_at"]
    assert [(item["job_title"], item["status"]) for item in mine["items"]] == [
        ("Backend Engineer", "Reviewed")
    ]


def test_the_unique_constraint_rejects_a_racing_duplicate(
    client: TestClient, db_session: Session
) -> None:
    employer = _headers(client, "employer@example.com", "Employer")
    candidate = _headers(client, "candidate@example.com", "Candidate")
    job_id = _job(client, employer)
    candidate_id = client.get("/api/auth/me", headers=candidate).json()["id"]
    assert _apply(client, job_id, candidate).status_code == 201
    repository = ApplicationRepository(db_session)
    draft = ApplicationDraft(cover_letter=COVER_LETTER, resume_url=None)

    # Skip the service's pre-check, as a concurrent request would: the constraint decides.
    with pytest.raises(ApplicationAlreadyExistsError):
        repository.add(job_id=job_id, candidate_id=candidate_id, draft=draft)

    # Only the savepoint was rolled back; the session is still usable.
    count = db_session.scalar(select(func.count()).select_from(Application))
    assert count == 1


def test_closing_a_job_keeps_its_applications_and_blocks_new_ones(client: TestClient) -> None:
    employer = _headers(client, "employer@example.com", "Employer")
    first = _headers(client, "first@example.com", "Candidate")
    second = _headers(client, "second@example.com", "Candidate")
    job_id = _job(client, employer)
    application = _apply(client, job_id, first).json()

    client.patch(f"/api/jobs/{job_id}", json={"status": "Closed"}, headers=employer)

    assert _apply(client, job_id, second).status_code == 409
    applicants = client.get(f"/api/jobs/{job_id}/applications", headers=employer).json()
    assert [item["id"] for item in applicants["items"]] == [application["id"]]
    mine = client.get("/api/me/applications", headers=first).json()["items"]
    assert [(item["id"], item["job_status"]) for item in mine] == [(application["id"], "Closed")]


def test_applications_survive_an_application_restart(
    client: TestClient, integration_settings: Settings
) -> None:
    employer = _headers(client, "employer@example.com", "Employer")
    candidate = _headers(client, "candidate@example.com", "Candidate")
    application = _apply(client, _job(client, employer), candidate).json()

    restarted = create_app(integration_settings, password_hasher=fast_password_hasher())
    with TestClient(restarted) as again:
        items = again.get("/api/me/applications", headers=candidate).json()["items"]

    assert [item["id"] for item in items] == [application["id"]]
