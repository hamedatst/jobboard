"""Tests for M4 applications, duplicate prevention, tracking, review, and closure retention."""

from collections.abc import Generator
from datetime import datetime
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

import applications.data.models  # noqa: F401
import identity.data.models  # noqa: F401
import jobs.data.models  # noqa: F401
from applications.data.models import Application
from composition.app import create_app
from shared.config import Settings, get_settings
from shared.database import Base, get_db

VALID_DESCRIPTION = (
    "Build and maintain Python backend APIs and PostgreSQL schemas in a collaborative team."
)
VALID_COVER_LETTER = (
    "I have five years of Python and FastAPI experience and would love to join your team."
)


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret_key="applications-test-secret-key-with-sufficient-length",
        jwt_algorithm="HS256",
        access_token_expire_minutes=60,
    )


@pytest.fixture()
def db_session_factory(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "applications_test.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection: object, _connection_record: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    try:
        yield factory
    finally:
        engine.dispose()


@pytest.fixture()
def client(
    db_session_factory: sessionmaker[Session],
    test_settings: Settings,
) -> Generator[TestClient, None, None]:
    application: FastAPI = create_app(settings=test_settings)

    def _override_get_db() -> Generator[Session, None, None]:
        session = db_session_factory()
        try:
            yield session
        finally:
            session.close()

    application.dependency_overrides[get_db] = _override_get_db
    application.dependency_overrides[get_settings] = lambda: test_settings

    with TestClient(application) as test_client:
        yield test_client


def _register_and_login(client: TestClient, email: str, role: str) -> tuple[int, str]:
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "password-123", "role": role},
    )
    assert reg.status_code == 201
    user_id = reg.json()["id"]

    login = client.post(
        "/api/auth/login",
        json={"email": email, "password": "password-123"},
    )
    assert login.status_code == 200
    return user_id, login.json()["access_token"]


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _create_job(client: TestClient, employer_token: str, title: str = "Backend Engineer") -> int:
    resp = client.post(
        "/api/jobs",
        json={
            "title": title,
            "company_name": "Nordic Systems",
            "description": VALID_DESCRIPTION,
            "location": "Berlin, Germany",
            "work_mode": "Remote",
            "employment_type": "Full-time",
        },
        headers=_auth(employer_token),
    )
    assert resp.status_code == 201
    return int(resp.json()["id"])


def test_candidate_application_lifecycle_and_employer_review(client: TestClient) -> None:
    _, owner_token = _register_and_login(client, "owner@example.test", "Employer")
    candidate_id, cand_token = _register_and_login(client, "candidate@example.test", "Candidate")
    _, other_cand_token = _register_and_login(client, "othercand@example.test", "Candidate")

    job_id = _create_job(client, owner_token, title="Staff Python Developer")

    # Submit valid application with HTTPS resume_url
    apply_resp = client.post(
        f"/api/jobs/{job_id}/applications",
        json={
            "cover_letter": VALID_COVER_LETTER,
            "resume_url": "https://example.test/resume.pdf",
        },
        headers=_auth(cand_token),
    )
    assert apply_resp.status_code == 201
    created = apply_resp.json()
    assert created["job_id"] == job_id
    assert created["candidate_id"] == candidate_id
    assert created["cover_letter"] == VALID_COVER_LETTER
    assert created["resume_url"] == "https://example.test/resume.pdf"
    assert created["status"] == "Submitted"
    assert datetime.fromisoformat(created["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(created["updated_at"]).tzinfo is not None

    app_id = created["id"]

    # Duplicate application is rejected with 409
    dup_resp = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers=_auth(cand_token),
    )
    assert dup_resp.status_code == 409

    # Candidate sees own application with job_title; another candidate does not
    my_apps = client.get("/api/me/applications", headers=_auth(cand_token))
    assert my_apps.status_code == 200
    assert my_apps.json()["total"] == 1
    assert my_apps.json()["items"][0]["job_title"] == "Staff Python Developer"
    assert my_apps.json()["items"][0]["status"] == "Submitted"

    other_apps = client.get("/api/me/applications", headers=_auth(other_cand_token))
    assert other_apps.status_code == 200
    assert other_apps.json()["total"] == 0

    # Second candidate can apply to the same job without a resume_url
    second_apply = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER, "resume_url": None},
        headers=_auth(other_cand_token),
    )
    assert second_apply.status_code == 201
    assert second_apply.json()["resume_url"] is None

    # Employer sees both applicants with candidate_email
    applicants = client.get(f"/api/jobs/{job_id}/applications", headers=_auth(owner_token))
    assert applicants.status_code == 200
    assert applicants.json()["total"] == 2
    emails = {item["candidate_email"] for item in applicants.json()["items"]}
    assert emails == {"candidate@example.test", "othercand@example.test"}

    # Employer updates application status to Reviewed, then Rejected
    reviewed = client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Reviewed"},
        headers=_auth(owner_token),
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["status"] == "Reviewed"

    # Candidate sees updated status
    updated_my_apps = client.get("/api/me/applications", headers=_auth(cand_token))
    assert updated_my_apps.json()["items"][0]["status"] == "Reviewed"

    rejected = client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Rejected"},
        headers=_auth(owner_token),
    )
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "Rejected"


def test_closed_job_rejects_new_applications_and_retains_existing(client: TestClient) -> None:
    _, owner_token = _register_and_login(client, "owner@example.test", "Employer")
    _, cand1_token = _register_and_login(client, "cand1@example.test", "Candidate")
    _, cand2_token = _register_and_login(client, "cand2@example.test", "Candidate")

    job_id = _create_job(client, owner_token, title="Cloud Engineer")

    first = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers=_auth(cand1_token),
    )
    assert first.status_code == 201
    app_id = first.json()["id"]

    # Employer closes the job
    close_resp = client.patch(
        f"/api/jobs/{job_id}",
        json={"status": "Closed"},
        headers=_auth(owner_token),
    )
    assert close_resp.status_code == 200

    # New application to closed job returns 409
    closed_apply = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers=_auth(cand2_token),
    )
    assert closed_apply.status_code == 409

    # Existing application remains stored and visible to both candidate and employer
    cand_apps = client.get("/api/me/applications", headers=_auth(cand1_token))
    assert cand_apps.status_code == 200
    assert cand_apps.json()["total"] == 1
    assert cand_apps.json()["items"][0]["job_title"] == "Cloud Engineer"

    emp_apps = client.get(f"/api/jobs/{job_id}/applications", headers=_auth(owner_token))
    assert emp_apps.status_code == 200
    assert emp_apps.json()["total"] == 1

    # Employer can still update status of retained application
    status_resp = client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Reviewed"},
        headers=_auth(owner_token),
    )
    assert status_resp.status_code == 200
    assert status_resp.json()["status"] == "Reviewed"


def test_authorization_ownership_and_missing_resources(client: TestClient) -> None:
    _, owner_token = _register_and_login(client, "owner@example.test", "Employer")
    _, other_emp_token = _register_and_login(client, "otheremp@example.test", "Employer")
    _, cand_token = _register_and_login(client, "cand@example.test", "Candidate")

    job_id = _create_job(client, owner_token)

    # Unauthenticated -> 401
    assert (
        client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": VALID_COVER_LETTER},
        ).status_code
        == 401
    )
    assert client.get("/api/me/applications").status_code == 401
    assert client.get(f"/api/jobs/{job_id}/applications").status_code == 401

    # Employer cannot submit applications or list /api/me/applications -> 403
    assert (
        client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": VALID_COVER_LETTER},
            headers=_auth(owner_token),
        ).status_code
        == 403
    )
    assert client.get("/api/me/applications", headers=_auth(owner_token)).status_code == 403

    app_id = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers=_auth(cand_token),
    ).json()["id"]

    # Candidate cannot view job applicants or update application status -> 403
    assert (
        client.get(f"/api/jobs/{job_id}/applications", headers=_auth(cand_token)).status_code == 403
    )
    assert (
        client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
            headers=_auth(cand_token),
        ).status_code
        == 403
    )

    # Non-owning employer cannot view applicants or update status -> 403
    assert (
        client.get(f"/api/jobs/{job_id}/applications", headers=_auth(other_emp_token)).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
            headers=_auth(other_emp_token),
        ).status_code
        == 403
    )

    # Missing resources -> 404
    assert (
        client.post(
            "/api/jobs/999999/applications",
            json={"cover_letter": VALID_COVER_LETTER},
            headers=_auth(cand_token),
        ).status_code
        == 404
    )
    assert (
        client.get("/api/jobs/999999/applications", headers=_auth(owner_token)).status_code == 404
    )
    assert (
        client.patch(
            "/api/applications/999999/status",
            json={"status": "Reviewed"},
            headers=_auth(owner_token),
        ).status_code
        == 404
    )


@pytest.mark.parametrize(
    "payload",
    [
        {"cover_letter": "Too short"},
        {"cover_letter": "                    "},
        {"cover_letter": "A" * 1001},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": ""},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "not-a-url"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "ftp://example.test/cv.pdf"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "javascript:alert(1)"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "/relative/cv.pdf"},
    ],
)
def test_application_validation_returns_422(
    client: TestClient,
    payload: dict[str, object],
) -> None:
    _, owner_token = _register_and_login(client, "valowner@example.test", "Employer")
    _, cand_token = _register_and_login(client, "valcand@example.test", "Candidate")
    job_id = _create_job(client, owner_token)

    resp = client.post(
        f"/api/jobs/{job_id}/applications",
        json=payload,
        headers=_auth(cand_token),
    )
    assert resp.status_code == 422


def test_status_update_and_pagination_validation_returns_422(client: TestClient) -> None:
    _, owner_token = _register_and_login(client, "stowner@example.test", "Employer")
    _, cand_token = _register_and_login(client, "stcand@example.test", "Candidate")
    job_id = _create_job(client, owner_token)
    app_id = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers=_auth(cand_token),
    ).json()["id"]

    assert (
        client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Accepted"},
            headers=_auth(owner_token),
        ).status_code
        == 422
    )
    assert (
        client.get(
            "/api/me/applications",
            params={"page": 0},
            headers=_auth(cand_token),
        ).status_code
        == 422
    )
    assert (
        client.get(
            f"/api/jobs/{job_id}/applications",
            params={"page_size": 0},
            headers=_auth(owner_token),
        ).status_code
        == 422
    )


def test_database_enforces_unique_application_and_foreign_key_constraints(
    client: TestClient,
    db_session_factory: sessionmaker[Session],
) -> None:
    _, owner_token = _register_and_login(client, "fkowner@example.test", "Employer")
    cand_id, cand_token = _register_and_login(client, "fkcand@example.test", "Candidate")
    job_id = _create_job(client, owner_token)

    resp = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": VALID_COVER_LETTER},
        headers=_auth(cand_token),
    )
    assert resp.status_code == 201

    # Direct DB insert violating unique (job_id, candidate_id) must fail
    with db_session_factory() as session:
        session.add(
            Application(
                job_id=job_id,
                candidate_id=cand_id,
                cover_letter=VALID_COVER_LETTER,
                resume_url=None,
                status="Submitted",
            )
        )
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

    # Direct DB insert violating foreign key constraint must fail
    with db_session_factory() as session:
        conn: Connection = session.connection()
        assert conn is not None
        session.add(
            Application(
                job_id=999999,
                candidate_id=cand_id,
                cover_letter=VALID_COVER_LETTER,
                resume_url=None,
                status="Submitted",
            )
        )
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()
