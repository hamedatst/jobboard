import json
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from app.core.config import ApplicationsSettings
from app.core.security import TOKEN_ISSUER
from app.db.base import Base
from app.events.contracts import EVENT_JOB_CLOSED, EVENT_JOB_CREATED, EVENT_JOB_UPDATED
from app.main import create_app

TEST_SECRET = "test-only-jwt-secret-value-at-least-32-chars"
VALID_COVER_LETTER = (
    "I have five years of experience building distributed backend services with Python and FastAPI."
)


def _make_token(*, user_id: UUID | None = None, email: str, role: str) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(user_id or uuid4()),
            "email": email,
            "role": role,
            "iss": TOKEN_ISSUER,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=60)).timestamp()),
        },
        TEST_SECRET,
        algorithm="HS256",
    )


def _auth_headers(*, user_id: UUID | None = None, email: str, role: str) -> dict[str, str]:
    token = _make_token(user_id=user_id, email=email, role=role)
    return {"Authorization": f"Bearer {token}"}


def _create_test_env():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    settings = ApplicationsSettings(
        database_url="sqlite+pysqlite:///:memory:",
        broker_url="amqp://guest:guest@broker:5672/%2F",
        jwt_secret=TEST_SECRET,
        enable_event_consumer=False,
        projection_wait_attempts=0,
    )
    app = create_app(settings=settings, engine=engine)
    return app, engine


def _deliver_job_event(
    app,
    *,
    event_type: str,
    job_id: UUID,
    employer_id: UUID,
    title: str = "Backend Engineer",
    company_name: str = "Acme Labs",
    status: str = "Published",
    occurred_at: datetime | None = None,
) -> None:
    raw = json.dumps(
        {
            "event_id": str(uuid4()),
            "event_type": event_type,
            "event_version": 1,
            "occurred_at": (occurred_at or datetime.now(UTC)).isoformat(),
            "producer": "jobs",
            "payload": {
                "job_id": str(job_id),
                "employer_id": str(employer_id),
                "title": title,
                "company_name": company_name,
                "status": status,
            },
        }
    ).encode("utf-8")
    app.state.event_projector.handle_raw_message(raw)


def test_full_application_submission_review_status_and_retention_after_job_closure() -> None:
    app, engine = _create_test_env()
    employer_id = uuid4()
    candidate_id = uuid4()
    other_candidate_id = uuid4()
    job_id = uuid4()

    employer_headers = _auth_headers(
        user_id=employer_id, email="owner@example.test", role="Employer"
    )
    candidate_headers = _auth_headers(
        user_id=candidate_id, email="candidate@example.test", role="Candidate"
    )
    other_candidate_headers = _auth_headers(
        user_id=other_candidate_id, email="other@example.test", role="Candidate"
    )

    with TestClient(app) as client:
        # Simulate Jobs service publishing job.created through RabbitMQ
        _deliver_job_event(
            app,
            event_type=EVENT_JOB_CREATED,
            job_id=job_id,
            employer_id=employer_id,
            title="Senior FastAPI Engineer",
            company_name="Acme Labs",
            status="Published",
        )

        # Candidate submits valid application with optional resume_url
        submit_resp = client.post(
            f"/api/jobs/{job_id}/applications",
            json={
                "cover_letter": VALID_COVER_LETTER,
                "resume_url": "https://example.test/resume.pdf",
            },
            headers=candidate_headers,
        )
        assert submit_resp.status_code == 201
        created = submit_resp.json()
        assert created["job_id"] == str(job_id)
        assert created["candidate_id"] == str(candidate_id)
        assert created["status"] == "Submitted"
        assert created["resume_url"] == "https://example.test/resume.pdf"
        assert created["job_title"] == "Senior FastAPI Engineer"
        assert created["created_at"].endswith(("Z", "+00:00"))
        app_id = created["id"]

        # Duplicate application by same candidate rejected with 409
        dup_resp = client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": VALID_COVER_LETTER},
            headers=candidate_headers,
        )
        assert dup_resp.status_code == 409

        # Candidate sees own application; other candidate sees none (privacy)
        my_apps = client.get("/api/me/applications", headers=candidate_headers)
        assert my_apps.status_code == 200
        assert my_apps.json()["total"] == 1
        assert my_apps.json()["items"][0]["job_title"] == "Senior FastAPI Engineer"
        assert my_apps.json()["items"][0]["status"] == "Submitted"

        other_apps = client.get("/api/me/applications", headers=other_candidate_headers)
        assert other_apps.status_code == 200
        assert other_apps.json()["total"] == 0

        # Owning employer sees applicant with candidate_email, cover_letter, resume_url
        applicants = client.get(f"/api/jobs/{job_id}/applications", headers=employer_headers)
        assert applicants.status_code == 200
        assert applicants.json()["total"] == 1
        applicant = applicants.json()["items"][0]
        assert applicant["candidate_email"] == "candidate@example.test"
        assert applicant["cover_letter"] == VALID_COVER_LETTER
        assert applicant["resume_url"] == "https://example.test/resume.pdf"

        # Owning employer updates status to Reviewed
        review_resp = client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
            headers=employer_headers,
        )
        assert review_resp.status_code == 200
        assert review_resp.json()["status"] == "Reviewed"

        # Candidate sees updated status
        updated_my_apps = client.get("/api/me/applications", headers=candidate_headers)
        assert updated_my_apps.json()["items"][0]["status"] == "Reviewed"

        # Jobs service emits job.closed -> existing application retained, new submission gets 409
        _deliver_job_event(
            app,
            event_type=EVENT_JOB_CLOSED,
            job_id=job_id,
            employer_id=employer_id,
            title="Senior FastAPI Engineer",
            company_name="Acme Labs",
            status="Closed",
            occurred_at=datetime.now(UTC) + timedelta(seconds=5),
        )

        closed_apply = client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": VALID_COVER_LETTER},
            headers=other_candidate_headers,
        )
        assert closed_apply.status_code == 409

        # Existing application still retained for both candidate and employer after job closure
        retained_candidate = client.get("/api/me/applications", headers=candidate_headers)
        assert retained_candidate.status_code == 200
        assert retained_candidate.json()["total"] == 1

        retained_employer = client.get(
            f"/api/jobs/{job_id}/applications", headers=employer_headers
        )
        assert retained_employer.status_code == 200
        assert retained_employer.json()["total"] == 1

        # Owner can still update status of retained application on closed job
        reject_resp = client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Rejected"},
            headers=employer_headers,
        )
        assert reject_resp.status_code == 200
        assert reject_resp.json()["status"] == "Rejected"

    engine.dispose()


def test_role_and_ownership_authorization_for_applications() -> None:
    app, engine = _create_test_env()
    owner_id = uuid4()
    other_employer_id = uuid4()
    candidate_id = uuid4()
    job_id = uuid4()

    owner_headers = _auth_headers(user_id=owner_id, email="owner@example.test", role="Employer")
    other_employer_headers = _auth_headers(
        user_id=other_employer_id, email="other-emp@example.test", role="Employer"
    )
    candidate_headers = _auth_headers(
        user_id=candidate_id, email="cand@example.test", role="Candidate"
    )

    with TestClient(app) as client:
        _deliver_job_event(
            app,
            event_type=EVENT_JOB_CREATED,
            job_id=job_id,
            employer_id=owner_id,
        )

        # Unauthenticated blocked with 401
        assert (
            client.post(
                f"/api/jobs/{job_id}/applications", json={"cover_letter": VALID_COVER_LETTER}
            ).status_code
            == 401
        )
        assert client.get("/api/me/applications").status_code == 401
        assert client.get(f"/api/jobs/{job_id}/applications").status_code == 401

        # Employer cannot submit applications or read candidate /api/me/applications
        assert (
            client.post(
                f"/api/jobs/{job_id}/applications",
                json={"cover_letter": VALID_COVER_LETTER},
                headers=owner_headers,
            ).status_code
            == 403
        )
        assert client.get("/api/me/applications", headers=owner_headers).status_code == 403

        # Candidate submits application (without resume_url -> null permitted)
        created = client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": VALID_COVER_LETTER, "resume_url": None},
            headers=candidate_headers,
        )
        assert created.status_code == 201
        assert created.json()["resume_url"] is None
        app_id = created.json()["id"]

        # Candidate cannot view job applicants or update application status
        assert (
            client.get(f"/api/jobs/{job_id}/applications", headers=candidate_headers).status_code
            == 403
        )
        assert (
            client.patch(
                f"/api/applications/{app_id}/status",
                json={"status": "Reviewed"},
                headers=candidate_headers,
            ).status_code
            == 403
        )

        # Non-owning employer cannot view applicants or update status
        assert (
            client.get(
                f"/api/jobs/{job_id}/applications", headers=other_employer_headers
            ).status_code
            == 403
        )
        assert (
            client.patch(
                f"/api/applications/{app_id}/status",
                json={"status": "Reviewed"},
                headers=other_employer_headers,
            ).status_code
            == 403
        )

    engine.dispose()


@pytest.mark.parametrize(
    "payload",
    [
        {"cover_letter": "Too short"},
        {"cover_letter": "   " * 10},
        {"cover_letter": "x" * 1001},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": ""},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "/relative/resume.pdf"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "ftp://example.test/resume.pdf"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "javascript:alert(1)"},
        {"cover_letter": VALID_COVER_LETTER, "resume_url": "https://example.test/has space.pdf"},
    ],
)
def test_application_validation_returns_422(payload: dict) -> None:
    app, engine = _create_test_env()
    employer_id = uuid4()
    job_id = uuid4()
    candidate_headers = {
        "Authorization": f"Bearer {_make_token(email='cand@example.test', role='Candidate')}"
    }

    with TestClient(app) as client:
        _deliver_job_event(
            app, event_type=EVENT_JOB_CREATED, job_id=job_id, employer_id=employer_id
        )
        resp = client.post(
            f"/api/jobs/{job_id}/applications", json=payload, headers=candidate_headers
        )

    assert resp.status_code == 422
    engine.dispose()


def test_missing_resources_invalid_status_and_out_of_order_event_guard() -> None:
    app, engine = _create_test_env()
    employer_id = uuid4()
    job_id = uuid4()
    employer_headers = _auth_headers(
        user_id=employer_id, email="owner@example.test", role="Employer"
    )
    candidate_headers = _auth_headers(email="cand@example.test", role="Candidate")

    with TestClient(app) as client:
        # Missing job / application return 404
        assert (
            client.post(
                f"/api/jobs/{uuid4()}/applications",
                json={"cover_letter": VALID_COVER_LETTER},
                headers=candidate_headers,
            ).status_code
            == 404
        )
        assert (
            client.get("/api/jobs/not-a-uuid/applications", headers=employer_headers).status_code
            == 404
        )
        assert (
            client.patch(
                f"/api/applications/{uuid4()}/status",
                json={"status": "Reviewed"},
                headers=employer_headers,
            ).status_code
            == 404
        )

        # Invalid status & invalid pagination return 422
        assert (
            client.patch(
                f"/api/applications/{uuid4()}/status",
                json={"status": "Hired"},
                headers=employer_headers,
            ).status_code
            == 422
        )
        assert (
            client.get("/api/me/applications?page=0", headers=candidate_headers).status_code == 422
        )

        # Newer closed event is not overwritten by stale earlier updated event
        t_now = datetime.now(UTC)
        _deliver_job_event(
            app,
            event_type=EVENT_JOB_CLOSED,
            job_id=job_id,
            employer_id=employer_id,
            title="New Title",
            status="Closed",
            occurred_at=t_now + timedelta(seconds=10),
        )
        _deliver_job_event(
            app,
            event_type=EVENT_JOB_UPDATED,
            job_id=job_id,
            employer_id=employer_id,
            title="Stale Title",
            status="Published",
            occurred_at=t_now,
        )
        stale_apply = client.post(
            f"/api/jobs/{job_id}/applications",
            json={"cover_letter": VALID_COVER_LETTER},
            headers=candidate_headers,
        )
        assert stale_apply.status_code == 409

    engine.dispose()
