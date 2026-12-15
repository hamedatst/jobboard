"""Integrated end-to-end evaluation tests verifying all SRS v1.0 scenarios."""

from collections.abc import Generator
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session, sessionmaker

import app.db.models  # noqa: F401
from app.core.config import Settings, get_settings
from app.db.base import Base
from app.db.models.application import Application
from app.db.models.job import Job
from app.db.session import get_db
from app.main import create_app

TEST_SECRET_KEY = "integrated-m5-evaluation-secret"


def _create_persistent_client(db_file: Path) -> tuple[TestClient, sessionmaker[Session]]:
    """Create a FastAPI TestClient backed by a file-persisted SQLite DB with FK enforcement."""
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection: object, _record: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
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
    return TestClient(app), session_factory


def test_complete_srs_evaluation_scenarios_with_restart_persistence(tmp_path: Path) -> None:
    db_file = tmp_path / "jobboard_eval.sqlite3"
    client, _ = _create_persistent_client(db_file)

    # 1. Health check reports 200 when database is available
    health_ok = client.get("/api/health")
    assert health_ok.status_code == 200
    assert health_ok.json()["database"] == "connected"

    # 2. Candidate and two Employers register and log in
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "Candidate@Eval.Example",
                "password": "Password123!",
                "role": "Candidate",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "employer1@eval.example",
                "password": "Password123!",
                "role": "Employer",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "employer2@eval.example",
                "password": "Password123!",
                "role": "Employer",
            },
        ).status_code
        == 201
    )
    # Case-insensitive duplicate registration rejected
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "candidate@eval.example",
                "password": "Password123!",
                "role": "Candidate",
            },
        ).status_code
        == 409
    )

    cand_token = client.post(
        "/api/auth/login",
        json={"email": "candidate@eval.example", "password": "Password123!"},
    ).json()["access_token"]
    emp1_token = client.post(
        "/api/auth/login",
        json={"email": "employer1@eval.example", "password": "Password123!"},
    ).json()["access_token"]
    emp2_token = client.post(
        "/api/auth/login",
        json={"email": "employer2@eval.example", "password": "Password123!"},
    ).json()["access_token"]

    # 3. Candidate cannot publish jobs
    job_payload = {
        "title": "Senior Backend Engineer",
        "company_name": "Ferrara Systems",
        "description": (
            "Build and operate our monolithic FastAPI backend and PostgreSQL database services."
        ),
        "location": "Ferrara, Italy",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
    }
    assert (
        client.post(
            "/api/jobs",
            json=job_payload,
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 403
    )

    # 4. Employer 1 publishes a valid job
    created_job = client.post(
        "/api/jobs",
        json=job_payload,
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert created_job.status_code == 201
    job_id = created_job.json()["id"]
    assert created_job.json()["status"] == "Published"

    # 5. Public guest finds the job via search + filters and views full details
    search_resp = client.get(
        "/api/jobs",
        params={
            "q": "ferrara",
            "location": "italy",
            "work_mode": "Hybrid",
            "employment_type": "Full-time",
        },
    )
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 1
    assert search_resp.json()["items"][0]["id"] == job_id

    detail_resp = client.get(f"/api/jobs/{job_id}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["description"] == job_payload["description"]

    # 6. Candidate submits an application
    apply_resp = client.post(
        f"/api/jobs/{job_id}/applications",
        json={
            "cover_letter": (
                "I have extensive Python, FastAPI, and PostgreSQL production experience."
            ),
            "resume_url": "https://example.com/resumes/candidate.pdf",
        },
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert apply_resp.status_code == 201
    app_id = apply_resp.json()["id"]
    assert apply_resp.json()["status"] == "Submitted"

    # 7. Simulate backend restart: discard old client/app and create fresh app against same DB file
    client.close()
    restarted_client, _ = _create_persistent_client(db_file)

    # Application and user session survive restart
    persisted_apps = restarted_client.get(
        "/api/me/applications",
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert persisted_apps.status_code == 200
    assert persisted_apps.json()["total"] == 1
    assert persisted_apps.json()["items"][0]["id"] == app_id
    assert persisted_apps.json()["items"][0]["job_title"] == "Senior Backend Engineer"

    # 8. Duplicate application is rejected with 409
    assert (
        restarted_client.post(
            f"/api/jobs/{job_id}/applications",
            json={
                "cover_letter": "Trying to submit a duplicate application after backend restart."
            },
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 409
    )

    # 9. Employer 2 cannot modify Employer 1's job or view/update its applicants
    assert (
        restarted_client.patch(
            f"/api/jobs/{job_id}",
            json={"title": "Unauthorized Edit"},
            headers={"Authorization": f"Bearer {emp2_token}"},
        ).status_code
        == 403
    )
    assert (
        restarted_client.get(
            f"/api/jobs/{job_id}/applications",
            headers={"Authorization": f"Bearer {emp2_token}"},
        ).status_code
        == 403
    )
    assert (
        restarted_client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
            headers={"Authorization": f"Bearer {emp2_token}"},
        ).status_code
        == 403
    )

    # 10. Employer 1 views applicants and marks the application as Reviewed
    applicants = restarted_client.get(
        f"/api/jobs/{job_id}/applications",
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert applicants.status_code == 200
    assert applicants.json()["items"][0]["candidate_email"] == "candidate@eval.example"
    assert (
        applicants.json()["items"][0]["resume_url"]
        == "https://example.com/resumes/candidate.pdf"
    )

    status_update = restarted_client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Reviewed"},
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert status_update.status_code == 200
    assert status_update.json()["status"] == "Reviewed"

    # 11. Candidate sees updated Reviewed status
    updated_cand_apps = restarted_client.get(
        "/api/me/applications",
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert updated_cand_apps.json()["items"][0]["status"] == "Reviewed"

    # 12. Employer 1 closes job -> hidden from public search & public detail (404),
    #     rejects new applications (409), retains existing applications
    assert (
        restarted_client.patch(
            f"/api/jobs/{job_id}",
            json={"status": "Closed"},
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 200
    )
    assert restarted_client.get("/api/jobs").json()["total"] == 0
    assert restarted_client.get(f"/api/jobs/{job_id}").status_code == 404
    assert (
        restarted_client.get(
            "/api/employer/jobs",
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).json()["items"][0]["status"]
        == "Closed"
    )

    # Second candidate cannot apply to closed job -> 409
    restarted_client.post(
        "/api/auth/register",
        json={
            "email": "candidate2@eval.example",
            "password": "Password123!",
            "role": "Candidate",
        },
    )
    cand2_token = restarted_client.post(
        "/api/auth/login",
        json={"email": "candidate2@eval.example", "password": "Password123!"},
    ).json()["access_token"]
    assert (
        restarted_client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": "Applying after this job posting was closed by employer."},
            headers={"Authorization": f"Bearer {cand2_token}"},
        ).status_code
        == 409
    )

    # Existing application remains retained for both candidate and employer
    assert (
        restarted_client.get(
            "/api/me/applications",
            headers={"Authorization": f"Bearer {cand_token}"},
        ).json()["total"]
        == 1
    )
    assert (
        restarted_client.get(
            f"/api/jobs/{job_id}/applications",
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).json()["total"]
        == 1
    )
    restarted_client.close()


def test_database_outage_and_recovery_preserves_data(tmp_path: Path) -> None:
    db_file = tmp_path / "jobboard_recovery.sqlite3"
    client, session_factory = _create_persistent_client(db_file)

    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "resilient-emp@example.com",
                "password": "Password123!",
                "role": "Employer",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "resilient-cand@example.com",
                "password": "Password123!",
                "role": "Candidate",
            },
        ).status_code
        == 201
    )
    emp_token = client.post(
        "/api/auth/login",
        json={"email": "resilient-emp@example.com", "password": "Password123!"},
    ).json()["access_token"]
    cand_token = client.post(
        "/api/auth/login",
        json={"email": "resilient-cand@example.com", "password": "Password123!"},
    ).json()["access_token"]

    job_id = client.post(
        "/api/jobs",
        json={
            "title": "Resilient Platform Engineer",
            "company_name": "Ferrara Cloud",
            "description": (
                "Maintain resilient backend APIs and PostgreSQL storage across outages."
            ),
            "location": "Ferrara, Italy",
            "work_mode": "Remote",
            "employment_type": "Full-time",
        },
        headers={"Authorization": f"Bearer {emp_token}"},
    ).json()["id"]

    app_id = client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": "Testing application persistence across temporary DB outages."},
        headers={"Authorization": f"Bearer {cand_token}"},
    ).json()["id"]

    # Simulate temporary database outage across all DB-dependent endpoints (M5-15)
    original_get_db = client.app.dependency_overrides[get_db]  # type: ignore[attr-defined]

    def failing_get_db() -> Generator[Session, None, None]:
        broken_session = MagicMock(spec=Session)
        db_down_error = OperationalError(
            "SELECT 1",
            {},
            Exception("connection refused: postgresql://secret:pass@db:5432/jobboard"),
        )
        broken_session.execute.side_effect = db_down_error
        broken_session.get.side_effect = db_down_error
        yield broken_session

    client.app.dependency_overrides[get_db] = failing_get_db  # type: ignore[attr-defined]

    health_outage = client.get("/api/health")
    assert health_outage.status_code == 503
    assert health_outage.json()["database"] == "unavailable"

    jobs_outage = client.get("/api/jobs")
    assert jobs_outage.status_code == 503
    assert "secret" not in jobs_outage.text.lower()
    assert "traceback" not in jobs_outage.text.lower()

    cand_apps_outage = client.get(
        "/api/me/applications",
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert cand_apps_outage.status_code == 503

    status_outage = client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Reviewed"},
        headers={"Authorization": f"Bearer {emp_token}"},
    )
    assert status_outage.status_code == 503

    # Simulate database recovery: restore live DB session and verify operations & data intact
    client.app.dependency_overrides[get_db] = original_get_db  # type: ignore[attr-defined]

    recovered_health = client.get("/api/health")
    assert recovered_health.status_code == 200
    assert recovered_health.json()["database"] == "connected"

    recovered_jobs = client.get("/api/jobs")
    assert recovered_jobs.status_code == 200
    assert recovered_jobs.json()["total"] == 1

    recovered_apps = client.get(
        "/api/me/applications",
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert recovered_apps.status_code == 200
    assert recovered_apps.json()["total"] == 1

    recovered_status = client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Reviewed"},
        headers={"Authorization": f"Bearer {emp_token}"},
    )
    assert recovered_status.status_code == 200
    assert recovered_status.json()["status"] == "Reviewed"
    assert session_factory is not None
    client.close()


def test_relational_foreign_key_constraints_enforced_by_database(tmp_path: Path) -> None:
    db_file = tmp_path / "jobboard_fk.sqlite3"
    client, session_factory = _create_persistent_client(db_file)

    with session_factory() as db:
        orphan_job = Job(
            employer_id=999999,
            title="Orphan Job",
            company_name="Ghost Corp",
            description="A sufficiently long description for testing foreign key constraints.",
            location="Nowhere",
            work_mode="Remote",
            employment_type="Full-time",
            status="Published",
        )
        db.add(orphan_job)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        orphan_app = Application(
            job_id=999999,
            candidate_id=999999,
            cover_letter="Testing that foreign keys reject orphaned application records.",
            status="Submitted",
        )
        db.add(orphan_app)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

    client.close()


def test_openapi_exposes_exact_srs_api_contract() -> None:
    app = create_app()
    schema = app.openapi()
    paths = schema["paths"]

    expected_operations = {
        ("/api/auth/register", "post"),
        ("/api/auth/login", "post"),
        ("/api/auth/me", "get"),
        ("/api/jobs", "get"),
        ("/api/jobs", "post"),
        ("/api/jobs/{job_id}", "get"),
        ("/api/jobs/{job_id}", "patch"),
        ("/api/employer/jobs", "get"),
        ("/api/jobs/{job_id}/applications", "post"),
        ("/api/jobs/{job_id}/applications", "get"),
        ("/api/me/applications", "get"),
        ("/api/applications/{application_id}/status", "patch"),
        ("/api/health", "get"),
    }

    actual_operations = {
        (path, method.lower())
        for path, methods in paths.items()
        for method in methods
        if method.lower() in {"get", "post", "put", "patch", "delete"}
    }

    assert actual_operations == expected_operations
    assert ("/api/jobs/{job_id}", "delete") not in actual_operations
