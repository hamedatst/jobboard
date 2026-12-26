"""Integrated M5 end-to-end verification of all SRS evaluation scenarios.

Exercises Alembic schema initialization, full candidate/employer workflows,
persistence across simulated backend restarts, authorization/ownership rules,
closed-job retention, and database outage recovery.
"""

from collections.abc import Generator
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from composition.app import create_app
from composition.health import get_database_health_checker
from shared.config import Settings, get_settings
from shared.database import check_database_health, get_db

BACKEND_ROOT = Path(__file__).resolve().parents[1]


def _make_app_for_db(db_url: str, settings: Settings) -> tuple[FastAPI, sessionmaker[Session]]:
    engine = create_engine(db_url, connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_connection: object, _connection_record: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    app = create_app(settings=settings)

    def _override_db() -> Generator[Session, None, None]:
        session = factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_database_health_checker] = lambda: (
        lambda: check_database_health(engine)
    )
    app.state._test_engine = engine
    return app, factory


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_complete_srs_evaluation_scenarios_with_alembic_and_restart(tmp_path: Path) -> None:
    db_file = tmp_path / "e2e_jobboard.db"
    db_url = f"sqlite+pysqlite:///{db_file}"

    # Initialize schema via Alembic migration (same migration used by Compose `migrate` service)
    alembic_cfg = Config(str(BACKEND_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    settings = Settings(
        database_url=db_url,
        jwt_secret_key="e2e-integration-test-secret-key-at-least-32-bytes",
        jwt_algorithm="HS256",
        access_token_expire_minutes=60,
    )

    # --- Process instance #1 (before simulated backend restart) ---
    app1, _ = _make_app_for_db(db_url, settings)
    try:
        with TestClient(app1) as client:
            # Health check succeeds
            assert client.get("/api/health").status_code == 200

            # 1. Register & log in Candidate, Employer 1, and Employer 2
            assert (
                client.post(
                    "/api/auth/register",
                    json={
                        "email": "candidate@example.test",
                        "password": "candidate-password",
                        "role": "Candidate",
                    },
                ).status_code
                == 201
            )
            assert (
                client.post(
                    "/api/auth/register",
                    json={
                        "email": "employer1@example.test",
                        "password": "employer1-password",
                        "role": "Employer",
                    },
                ).status_code
                == 201
            )
            assert (
                client.post(
                    "/api/auth/register",
                    json={
                        "email": "employer2@example.test",
                        "password": "employer2-password",
                        "role": "Employer",
                    },
                ).status_code
                == 201
            )

            cand_token = client.post(
                "/api/auth/login",
                json={"email": "candidate@example.test", "password": "candidate-password"},
            ).json()["access_token"]
            emp1_token = client.post(
                "/api/auth/login",
                json={"email": "employer1@example.test", "password": "employer1-password"},
            ).json()["access_token"]
            emp2_token = client.post(
                "/api/auth/login",
                json={"email": "employer2@example.test", "password": "employer2-password"},
            ).json()["access_token"]

            # 2. Candidate cannot publish jobs (403)
            job_payload = {
                "title": "Senior Full-Stack Engineer",
                "company_name": "Ferrara Tech",
                "description": (
                    "Develop React, TypeScript, FastAPI, and PostgreSQL features for our platform."
                ),
                "location": "Ferrara, Italy",
                "work_mode": "Hybrid",
                "employment_type": "Full-time",
            }
            assert (
                client.post("/api/jobs", json=job_payload, headers=_auth(cand_token)).status_code
                == 403
            )

            # 3. Employer 1 publishes a valid job
            created_job = client.post(
                "/api/jobs",
                json=job_payload,
                headers=_auth(emp1_token),
            )
            assert created_job.status_code == 201
            job_id = created_job.json()["id"]

            # 4. Public user finds the job via search and filters, and views full details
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
            assert detail_resp.json()["title"] == "Senior Full-Stack Engineer"

            # 5. Candidate submits an application
            apply_resp = client.post(
                f"/api/jobs/{job_id}/applications",
                json={
                    "cover_letter": (
                        "I am excited to contribute to Ferrara Tech with FastAPI and React."
                    ),
                    "resume_url": "https://example.test/candidate-cv.pdf",
                },
                headers=_auth(cand_token),
            )
            assert apply_resp.status_code == 201
            app_id = apply_resp.json()["id"]
    finally:
        app1.state._test_engine.dispose()

    # --- Process instance #2 (after simulated backend restart) ---
    app2, _ = _make_app_for_db(db_url, settings)
    try:
        with TestClient(app2) as client:
            assert client.get("/api/health").status_code == 200

            # Re-authenticate after restart (token survival across restarts is not required)
            cand_token = client.post(
                "/api/auth/login",
                json={"email": "candidate@example.test", "password": "candidate-password"},
            ).json()["access_token"]
            emp1_token = client.post(
                "/api/auth/login",
                json={"email": "employer1@example.test", "password": "employer1-password"},
            ).json()["access_token"]
            emp2_token = client.post(
                "/api/auth/login",
                json={"email": "employer2@example.test", "password": "employer2-password"},
            ).json()["access_token"]

            # 6. Application survived backend restart
            my_apps = client.get("/api/me/applications", headers=_auth(cand_token))
            assert my_apps.status_code == 200
            assert my_apps.json()["total"] == 1
            assert my_apps.json()["items"][0]["id"] == app_id
            assert my_apps.json()["items"][0]["status"] == "Submitted"

            # 7. Duplicate application is rejected (409)
            dup_resp = client.post(
                f"/api/jobs/{job_id}/applications",
                json={"cover_letter": "Attempting a duplicate submission to the same posting."},
                headers=_auth(cand_token),
            )
            assert dup_resp.status_code == 409

            # 8. Employer 2 cannot modify Employer 1's job or review its applicants (403)
            assert (
                client.patch(
                    f"/api/jobs/{job_id}",
                    json={"title": "Unauthorized Edit"},
                    headers=_auth(emp2_token),
                ).status_code
                == 403
            )
            assert (
                client.get(
                    f"/api/jobs/{job_id}/applications",
                    headers=_auth(emp2_token),
                ).status_code
                == 403
            )
            assert (
                client.patch(
                    f"/api/applications/{app_id}/status",
                    json={"status": "Reviewed"},
                    headers=_auth(emp2_token),
                ).status_code
                == 403
            )

            # 9. Employer 1 views applicants and marks application as Reviewed
            applicants = client.get(f"/api/jobs/{job_id}/applications", headers=_auth(emp1_token))
            assert applicants.status_code == 200
            assert applicants.json()["items"][0]["candidate_email"] == "candidate@example.test"

            review_resp = client.patch(
                f"/api/applications/{app_id}/status",
                json={"status": "Reviewed"},
                headers=_auth(emp1_token),
            )
            assert review_resp.status_code == 200
            assert review_resp.json()["status"] == "Reviewed"

            # 10. Candidate sees updated status
            cand_updated = client.get("/api/me/applications", headers=_auth(cand_token))
            assert cand_updated.json()["items"][0]["status"] == "Reviewed"

            # 11. Closing job removes it from public search/details and blocks new applications
            assert (
                client.patch(
                    f"/api/jobs/{job_id}",
                    json={"status": "Closed"},
                    headers=_auth(emp1_token),
                ).status_code
                == 200
            )
            assert client.get("/api/jobs").json()["total"] == 0
            assert client.get(f"/api/jobs/{job_id}").status_code == 404

            # Second candidate cannot apply to closed job (409)
            client.post(
                "/api/auth/register",
                json={
                    "email": "candidate2@example.test",
                    "password": "candidate2-password",
                    "role": "Candidate",
                },
            )
            cand2_token = client.post(
                "/api/auth/login",
                json={"email": "candidate2@example.test", "password": "candidate2-password"},
            ).json()["access_token"]
            assert (
                client.post(
                    f"/api/jobs/{job_id}/applications",
                    json={"cover_letter": "Trying to apply after the job has been closed."},
                    headers=_auth(cand2_token),
                ).status_code
                == 409
            )

            # Existing application remains accessible to both employer and candidate
            assert (
                client.get(f"/api/jobs/{job_id}/applications", headers=_auth(emp1_token)).json()[
                    "total"
                ]
                == 1
            )
            assert (
                client.get("/api/me/applications", headers=_auth(cand_token)).json()["total"] == 1
            )
    finally:
        app2.state._test_engine.dispose()


def test_database_outage_returns_safe_503_without_leaking_details() -> None:
    app = create_app()

    def _failing_db() -> Generator[Session, None, None]:
        raise OperationalError(
            "SELECT * FROM jobs",
            {},
            Exception("FATAL: password authentication failed for user jobboard"),
        )

    app.dependency_overrides[get_db] = _failing_db

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/jobs")

    assert response.status_code == 503
    assert response.json() == {
        "detail": "Database is temporarily unavailable.",
        "code": "service_unavailable",
    }
    assert "password" not in response.text.lower()
    assert "select" not in response.text.lower()
