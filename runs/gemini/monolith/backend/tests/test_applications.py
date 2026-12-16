"""Integration tests for M4 application submission, tracking, review, and closure retention."""

from collections.abc import Generator
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.db.models  # noqa: F401
from app.core.config import Settings, get_settings
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app

TEST_SECRET_KEY = "unit-test-secret-key-for-m4"

VALID_JOB_DESCRIPTION = (
    "Design, build, and maintain scalable web services and collaborate with cross-functional teams."
)
VALID_COVER_LETTER = (
    "I have five years of Python and React experience building reliable web platforms."
)


def _build_client() -> TestClient:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    test_settings = Settings(
        database_url="sqlite:///:memory:",
        secret_key=TEST_SECRET_KEY,
        access_token_expire_minutes=60,
    )
    app = create_app(settings=test_settings)

    def override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: test_settings
    return TestClient(app)


def _register_and_login(
    client: TestClient,
    *,
    email: str,
    role: str,
    password: str = "ValidPassword123!",
) -> tuple[int, str]:
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "role": role},
    )
    assert reg.status_code == 201
    user_id = reg.json()["id"]

    login = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200
    return user_id, login.json()["access_token"]


def _create_job(client: TestClient, employer_token: str, title: str = "Platform Engineer") -> int:
    resp = client.post(
        "/api/jobs",
        json={
            "title": title,
            "company_name": "Ferrara Tech",
            "description": VALID_JOB_DESCRIPTION,
            "location": "Ferrara, Italy",
            "work_mode": "Remote",
            "employment_type": "Full-time",
        },
        headers={"Authorization": f"Bearer {employer_token}"},
    )
    assert resp.status_code == 201
    return int(resp.json()["id"])


def test_candidate_application_submission_and_duplicate_prevention() -> None:
    client = _build_client()
    _, emp_token = _register_and_login(client, email="emp@example.com", role="Employer")
    cand_id, cand_token = _register_and_login(client, email="cand@example.com", role="Candidate")
    job_id = _create_job(client, emp_token)

    # Unauthenticated -> 401
    assert (
        client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": VALID_COVER_LETTER},
        ).status_code
        == 401
    )

    # Employer cannot submit applications -> 403
    assert (
        client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": VALID_COVER_LETTER},
            headers={"Authorization": f"Bearer {emp_token}"},
        ).status_code
        == 403
    )

    # Missing job -> 404
    assert (
        client.post(
            "/api/jobs/999999/applications",
            json={"cover_letter": VALID_COVER_LETTER},
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 404
    )

    # Valid submission with optional HTTPS resume URL -> 201
    created = client.post(
        f"/api/jobs/{job_id}/applications",
        json={
            "cover_letter": VALID_COVER_LETTER,
            "resume_url": "https://example.com/cv/candidate.pdf",
        },
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert created.status_code == 201
    body = created.json()
    assert isinstance(body["id"], int)
    assert body["job_id"] == job_id
    assert body["candidate_id"] == cand_id
    assert body["cover_letter"] == VALID_COVER_LETTER
    assert body["resume_url"] == "https://example.com/cv/candidate.pdf"
    assert body["status"] == "Submitted"
    assert datetime.fromisoformat(body["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(body["updated_at"]).tzinfo is not None

    # Duplicate application for same (job_id, candidate_id) -> 409
    duplicate = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert duplicate.status_code == 409

    # Valid submission without resume_url (omitted) to another job -> 201
    second_job_id = _create_job(client, emp_token, title="Backend Specialist")
    without_url = client.post(
        f"/api/jobs/{second_job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert without_url.status_code == 201
    assert without_url.json()["resume_url"] is None


@pytest.mark.parametrize(
    "payload",
    [
        {"cover_letter": "Too short"},
        {"cover_letter": " " * 25},
        {"cover_letter": "x" * 1001},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": ""},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "not-a-url"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "ftp://example.com/cv.pdf"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "javascript:alert(1)"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "/relative/cv.pdf"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "https://example.com/has space.pdf"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "https://no-tld"},
    ],
)
def test_application_submission_rejects_invalid_input_with_422(payload: dict[str, str]) -> None:
    client = _build_client()
    _, emp_token = _register_and_login(client, email="emp@example.com", role="Employer")
    _, cand_token = _register_and_login(client, email="cand@example.com", role="Candidate")
    job_id = _create_job(client, emp_token)

    resp = client.post(
        f"/api/jobs/{job_id}/applications",
        json=payload,
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert resp.status_code == 422


def test_candidate_tracking_isolation_employer_review_and_status_updates() -> None:
    client = _build_client()
    _, emp1_token = _register_and_login(client, email="emp1@example.com", role="Employer")
    _, emp2_token = _register_and_login(client, email="emp2@example.com", role="Employer")
    _, cand1_token = _register_and_login(client, email="cand1@example.com", role="Candidate")
    _, cand2_token = _register_and_login(client, email="cand2@example.com", role="Candidate")

    job_id = _create_job(client, emp1_token, title="Distributed Systems Engineer")

    app1 = client.post(
        f"/api/jobs/{job_id}/applications",
        json={
            "cover_letter": VALID_COVER_LETTER,
            "resume_url": "https://example.com/cand1.pdf",
        },
        headers={"Authorization": f"Bearer {cand1_token}"},
    ).json()
    app2 = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER, "resume_url": None},
        headers={"Authorization": f"Bearer {cand2_token}"},
    ).json()

    # Candidate listing auth & privacy isolation
    assert client.get("/api/me/applications").status_code == 401
    assert (
        client.get(
            "/api/me/applications",
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 403
    )

    cand1_apps = client.get(
        "/api/me/applications",
        headers={"Authorization": f"Bearer {cand1_token}"},
    )
    assert cand1_apps.status_code == 200
    cand1_body = cand1_apps.json()
    assert cand1_body["total"] == 1
    assert cand1_body["page"] == 1
    assert cand1_body["page_size"] == 10
    assert cand1_body["items"][0]["id"] == app1["id"]
    assert cand1_body["items"][0]["job_title"] == "Distributed Systems Engineer"
    assert cand1_body["items"][0]["status"] == "Submitted"

    # Employer applicant listing auth & ownership
    assert client.get(f"/api/jobs/{job_id}/applications").status_code == 401
    assert (
        client.get(
            f"/api/jobs/{job_id}/applications",
            headers={"Authorization": f"Bearer {cand1_token}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/jobs/{job_id}/applications",
            headers={"Authorization": f"Bearer {emp2_token}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/jobs/999999/applications",
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 404
    )

    applicants_resp = client.get(
        f"/api/jobs/{job_id}/applications",
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert applicants_resp.status_code == 200
    applicants_body = applicants_resp.json()
    assert applicants_body["total"] == 2
    assert {item["candidate_email"] for item in applicants_body["items"]} == {
        "cand1@example.com",
        "cand2@example.com",
    }
    assert "password_hash" not in applicants_resp.text

    # Application status updates: authorization, validation, and visibility to candidate
    assert (
        client.patch(
            f"/api/applications/{app1['id']}/status",
            json={"status": "Reviewed"},
        ).status_code
        == 401
    )
    assert (
        client.patch(
            f"/api/applications/{app1['id']}/status",
            json={"status": "Reviewed"},
            headers={"Authorization": f"Bearer {cand1_token}"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/applications/{app1['id']}/status",
            json={"status": "Reviewed"},
            headers={"Authorization": f"Bearer {emp2_token}"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/applications/999999/status",
            json={"status": "Reviewed"},
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/applications/{app1['id']}/status",
            json={"status": "Accepted"},
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 422
    )

    reviewed = client.patch(
        f"/api/applications/{app1['id']}/status",
        json={"status": "Reviewed"},
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["status"] == "Reviewed"

    rejected = client.patch(
        f"/api/applications/{app2['id']}/status",
        json={"status": "Rejected"},
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "Rejected"

    # Candidate sees updated Reviewed status
    refreshed_cand1 = client.get(
        "/api/me/applications",
        headers={"Authorization": f"Bearer {cand1_token}"},
    ).json()
    assert refreshed_cand1["items"][0]["status"] == "Reviewed"


def test_closed_job_rejects_new_applications_with_409_and_retains_existing_ones() -> None:
    client = _build_client()
    _, emp_token = _register_and_login(client, email="emp@example.com", role="Employer")
    _, cand1_token = _register_and_login(client, email="cand1@example.com", role="Candidate")
    _, cand2_token = _register_and_login(client, email="cand2@example.com", role="Candidate")

    job_id = _create_job(client, emp_token, title="Security Engineer")

    # Cand1 applies while job is Published
    submitted = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers={"Authorization": f"Bearer {cand1_token}"},
    )
    assert submitted.status_code == 201
    app_id = submitted.json()["id"]

    # Employer closes job
    closed = client.patch(
        f"/api/jobs/{job_id}",
        json={"status": "Closed"},
        headers={"Authorization": f"Bearer {emp_token}"},
    )
    assert closed.status_code == 200

    # New application to existing closed job -> 409 Conflict
    late_apply = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers={"Authorization": f"Bearer {cand2_token}"},
    )
    assert late_apply.status_code == 409

    # Existing application remains visible to Candidate and Employer and can still be reviewed
    cand1_list = client.get(
        "/api/me/applications",
        headers={"Authorization": f"Bearer {cand1_token}"},
    ).json()
    assert cand1_list["total"] == 1
    assert cand1_list["items"][0]["id"] == app_id
    assert cand1_list["items"][0]["job_status"] == "Closed"

    emp_applicants = client.get(
        f"/api/jobs/{job_id}/applications",
        headers={"Authorization": f"Bearer {emp_token}"},
    ).json()
    assert emp_applicants["total"] == 1
    assert emp_applicants["items"][0]["id"] == app_id

    updated = client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Reviewed"},
        headers={"Authorization": f"Bearer {emp_token}"},
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "Reviewed"
