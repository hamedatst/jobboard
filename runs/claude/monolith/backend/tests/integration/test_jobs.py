"""PostgreSQL integration tests for jobs: search SQL, pagination, closing, and persistence."""

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import Application
from app.main import create_app
from tests.support import fast_password_hasher

pytestmark = pytest.mark.integration

PASSWORD = "correct horse battery"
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


def _headers(client: TestClient, email: str, role: str = "Employer") -> dict[str, str]:
    client.post("/api/auth/register", json={"email": email, "password": PASSWORD, "role": role})
    token = client.post("/api/auth/login", json={"email": email, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


def _create(client: TestClient, headers: dict[str, str], **changes: Any) -> dict[str, Any]:
    response = client.post("/api/jobs", json={**JOB, **changes}, headers=headers)
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def test_search_filters_and_paginates_in_postgresql(client: TestClient) -> None:
    employer = _headers(client, "employer@example.com")
    for number in range(12):
        _create(client, employer, title=f"Engineer {number:02d}", company_name="ACME Corp")
    _create(
        client,
        employer,
        title="100% Remote Designer",
        company_name="Studio_X",
        work_mode="Remote",
        location="Remote EU",
    )

    first = client.get("/api/jobs", params={"q": "acme", "page_size": 5}).json()
    pages = [
        client.get("/api/jobs", params={"q": "acme", "page": page, "page_size": 5}).json()
        for page in (1, 2, 3)
    ]
    ids = [job["id"] for page in pages for job in page["items"]]

    assert first["total"] == 12
    assert len(ids) == len(set(ids)) == 12
    assert ids == sorted(ids, reverse=True)
    assert [
        job["title"] for job in client.get("/api/jobs", params={"q": "100%"}).json()["items"]
    ] == ["100% Remote Designer"]
    assert client.get("/api/jobs", params={"q": "o_x"}).json()["total"] == 0
    assert client.get("/api/jobs", params={"q": "studio_x"}).json()["total"] == 1
    remote = client.get("/api/jobs", params={"work_mode": "Remote", "location": "eu"}).json()
    assert remote["total"] == 1


def test_editing_updates_timestamps_and_closing_keeps_applications(
    client: TestClient, db_session: Session
) -> None:
    employer = _headers(client, "employer@example.com")
    _headers(client, "candidate@example.com", role="Candidate")
    job = _create(client, employer)
    candidate_id = client.get(
        "/api/auth/me", headers=_headers(client, "candidate@example.com", role="Candidate")
    ).json()["id"]
    db_session.add(Application(job_id=job["id"], candidate_id=candidate_id, cover_letter="x" * 20))
    db_session.commit()

    edited = client.patch(
        f"/api/jobs/{job['id']}", json={"title": "Lead Engineer"}, headers=employer
    )
    closed = client.patch(f"/api/jobs/{job['id']}", json={"status": "Closed"}, headers=employer)

    assert edited.json()["updated_at"] > job["updated_at"]
    assert closed.json()["status"] == "Closed"
    assert client.get("/api/jobs").json()["total"] == 0
    assert client.get(f"/api/jobs/{job['id']}").status_code == 404
    owner_view = client.get(f"/api/jobs/{job['id']}", headers=employer)
    assert owner_view.json()["status"] == "Closed"
    listing = client.get("/api/employer/jobs", headers=employer).json()
    assert [item["status"] for item in listing["items"]] == ["Closed"]
    assert db_session.scalars(select(Application.job_id)).all() == [job["id"]]


def test_jobs_survive_an_application_restart(
    client: TestClient, integration_settings: Settings
) -> None:
    employer = _headers(client, "employer@example.com")
    job = _create(client, employer)

    with TestClient(
        create_app(integration_settings, password_hasher=fast_password_hasher())
    ) as again:
        assert again.get(f"/api/jobs/{job['id']}").json() == job
