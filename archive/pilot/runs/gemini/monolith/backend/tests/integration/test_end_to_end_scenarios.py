"""Integrated end-to-end SRS evaluation scenarios and architectural boundary checks."""

import ast
from collections.abc import Generator
from datetime import datetime
from pathlib import Path
from typing import cast
from unittest.mock import MagicMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.api.dependencies import get_db_session
from app.core.config import Settings, get_settings
from app.db.base import Base
from app.main import create_app


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_complete_srs_workflow_survives_backend_restart(tmp_path: Path) -> None:
    """Verify SRS evaluation scenarios end-to-end, including restart persistence."""
    db_file = tmp_path / "persisted_e2e.db"
    settings = Settings(
        app_name="jobboard-backend-e2e",
        app_env="test",
        database_url=f"sqlite+pysqlite:///{db_file}",
        jwt_secret_key="e2e-shared-jwt-secret-key-at-least-32-chars",
        cors_origins="http://localhost:3000",
    )

    get_settings.cache_clear()
    app_instance_1 = create_app(settings=settings)
    Base.metadata.create_all(app_instance_1.state.engine)

    with TestClient(app_instance_1) as client:
        # 1. Health check OK
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        # 2. Candidate and Employer registration + login
        cand_reg = client.post(
            "/api/auth/register",
            json={
                "email": "candidate@example.test",
                "password": "CandidatePassword123",
                "role": "Candidate",
            },
        )
        assert cand_reg.status_code == 201
        assert "password_hash" not in cand_reg.text

        emp_reg = client.post(
            "/api/auth/register",
            json={
                "email": "owner@example.test",
                "password": "EmployerPassword123",
                "role": "Employer",
            },
        )
        assert emp_reg.status_code == 201

        other_emp_reg = client.post(
            "/api/auth/register",
            json={
                "email": "other-owner@example.test",
                "password": "EmployerPassword123",
                "role": "Employer",
            },
        )
        assert other_emp_reg.status_code == 201

        cand_token = client.post(
            "/api/auth/login",
            json={"email": "candidate@example.test", "password": "CandidatePassword123"},
        ).json()["access_token"]
        emp_token = client.post(
            "/api/auth/login",
            json={"email": "owner@example.test", "password": "EmployerPassword123"},
        ).json()["access_token"]
        other_emp_token = client.post(
            "/api/auth/login",
            json={"email": "other-owner@example.test", "password": "EmployerPassword123"},
        ).json()["access_token"]

        # 3. Candidate cannot publish jobs (403)
        cand_create_job = client.post(
            "/api/jobs",
            json={
                "title": "Unauthorized Job",
                "company_name": "Nope Co",
                "description": "Candidates must not be allowed to publish new job postings.",
                "location": "Remote",
                "work_mode": "Remote",
                "employment_type": "Full-time",
            },
            headers=_auth_header(cand_token),
        )
        assert cand_create_job.status_code == 403

        # 4. Employer publishes valid job
        job_res = client.post(
            "/api/jobs",
            json={
                "title": "Software Engineer",
                "company_name": "Example Studio",
                "description": (
                    "Develop and maintain FastAPI services, React interfaces, and PostgreSQL."
                ),
                "location": "Berlin, Germany",
                "work_mode": "Hybrid",
                "employment_type": "Full-time",
            },
            headers=_auth_header(emp_token),
        )
        assert job_res.status_code == 201
        job = job_res.json()
        job_id = int(job["id"])
        assert job["status"] == "Published"
        assert datetime.fromisoformat(job["created_at"]).tzinfo is not None

        # 5. Another employer cannot modify owner's job (403)
        hijack = client.patch(
            f"/api/jobs/{job_id}",
            json={"title": "Hijacked Title"},
            headers=_auth_header(other_emp_token),
        )
        assert hijack.status_code == 403

        # 6. Public user searches and views job details
        search = client.get(
            "/api/jobs",
            params={"q": "software", "location": "berlin", "work_mode": "Hybrid"},
        )
        assert search.status_code == 200
        assert search.json()["total"] == 1
        assert search.json()["items"][0]["id"] == job_id

        detail = client.get(f"/api/jobs/{job_id}")
        assert detail.status_code == 200
        assert detail.json()["title"] == "Software Engineer"

        # 7. Candidate submits an application
        apply_res = client.post(
            f"/api/jobs/{job_id}/applications",
            json={
                "cover_letter": "Excited to contribute Python and React skills to Example Studio.",
                "resume_url": "https://example.test/candidate-cv.pdf",
            },
            headers=_auth_header(cand_token),
        )
        assert apply_res.status_code == 201
        app_id = int(apply_res.json()["id"])
        assert apply_res.json()["status"] == "Submitted"

        # 8. Duplicate application is rejected (409)
        dup_apply = client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": "Trying to apply a second time to the same job posting."},
            headers=_auth_header(cand_token),
        )
        assert dup_apply.status_code == 409

    # 9. Simulate backend restart with a brand new FastAPI app instance on the persisted DB file
    app_instance_2 = create_app(settings=settings)
    with TestClient(app_instance_2) as restarted_client:
        # Employer views applicants and marks application Reviewed
        applicants = restarted_client.get(
            f"/api/jobs/{job_id}/applications",
            headers=_auth_header(emp_token),
        )
        assert applicants.status_code == 200
        assert applicants.json()["total"] == 1
        assert applicants.json()["items"][0]["candidate_email"] == "candidate@example.test"

        review = restarted_client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
            headers=_auth_header(emp_token),
        )
        assert review.status_code == 200
        assert review.json()["status"] == "Reviewed"

        # Candidate sees updated status after backend restart
        cand_apps = restarted_client.get(
            "/api/me/applications",
            headers=_auth_header(cand_token),
        )
        assert cand_apps.status_code == 200
        assert cand_apps.json()["total"] == 1
        assert cand_apps.json()["items"][0]["job_title"] == "Software Engineer"
        assert cand_apps.json()["items"][0]["status"] == "Reviewed"

        # Employer closes the job -> excluded from public access, rejects new applications,
        # but remains in employer's list and retains existing applications
        close_res = restarted_client.patch(
            f"/api/jobs/{job_id}",
            json={"status": "Closed"},
            headers=_auth_header(emp_token),
        )
        assert close_res.status_code == 200
        assert close_res.json()["status"] == "Closed"

        assert restarted_client.get("/api/jobs").json()["total"] == 0
        assert restarted_client.get(f"/api/jobs/{job_id}").status_code == 404

        emp_jobs = restarted_client.get(
            "/api/employer/jobs", headers=_auth_header(emp_token)
        ).json()
        assert emp_jobs["total"] == 1
        assert emp_jobs["items"][0]["status"] == "Closed"

        re_cand = restarted_client.post(
            "/api/auth/register",
            json={
                "email": "late-candidate@example.test",
                "password": "LatePassword123",
                "role": "Candidate",
            },
        )
        assert re_cand.status_code == 201
        late_token = restarted_client.post(
            "/api/auth/login",
            json={"email": "late-candidate@example.test", "password": "LatePassword123"},
        ).json()["access_token"]

        assert (
            restarted_client.post(
                f"/api/jobs/{job_id}/applications",
                json={"cover_letter": "Applying after job has already been closed by employer."},
                headers=_auth_header(late_token),
            ).status_code
            == 409
        )

        # Retained application remains visible to both candidate and employer
        assert (
            restarted_client.get(
                "/api/me/applications", headers=_auth_header(cand_token)
            ).json()["total"]
            == 1
        )
        assert (
            restarted_client.get(
                f"/api/jobs/{job_id}/applications", headers=_auth_header(emp_token)
            ).json()["total"]
            == 1
        )


def test_database_outage_returns_sanitized_503_and_recovers(api_client: TestClient) -> None:
    failing_session = MagicMock()
    failing_session.execute.side_effect = OperationalError(
        "SELECT 1", {}, Exception("db connection lost: password=secret")
    )

    def _failing_db() -> Generator[MagicMock, None, None]:
        yield failing_session

    app = cast(FastAPI, api_client.app)
    app.dependency_overrides[get_db_session] = _failing_db
    try:
        health_down = api_client.get("/api/health")
        assert health_down.status_code == 503
        assert "secret" not in health_down.text

        # Non-health DB route also handles SQLAlchemyError cleanly with 503 without leaking secrets
        failing_session.scalars.side_effect = OperationalError(
            "SELECT", {}, Exception("db connection lost: password=secret")
        )
        failing_session.scalar.side_effect = OperationalError(
            "SELECT", {}, Exception("db connection lost: password=secret")
        )
        jobs_down = api_client.get("/api/jobs")
        assert jobs_down.status_code == 503
        assert "secret" not in jobs_down.text
    finally:
        app.dependency_overrides.clear()

    # Recovery after outage ends
    assert api_client.get("/api/health").status_code == 200
    assert api_client.get("/api/jobs").status_code == 200


def test_layered_monolith_import_boundaries() -> None:
    """Verify strict architectural separation across API, Service, and Repository layers."""
    app_dir = Path(__file__).resolve().parents[2] / "app"

    def _imported_modules(py_file: Path) -> set[str]:
        tree = ast.parse(py_file.read_text(encoding="utf-8"))
        modules: set[str] = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                modules.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                modules.add(node.module)
        return modules

    for route_file in (app_dir / "api" / "routes").glob("*.py"):
        imports = _imported_modules(route_file)
        assert not any(m.startswith("sqlalchemy") for m in imports), route_file
        assert not any(m.startswith("app.repositories") for m in imports), route_file

    for service_file in (app_dir / "services").glob("*.py"):
        imports = _imported_modules(service_file)
        assert not any(m.startswith("fastapi") or m.startswith("starlette") for m in imports), (
            service_file
        )
        assert not any(m.startswith("sqlalchemy") for m in imports), service_file

    for repo_file in (app_dir / "repositories").glob("*.py"):
        imports = _imported_modules(repo_file)
        assert not any(m.startswith("fastapi") or m.startswith("starlette") for m in imports), (
            repo_file
        )
