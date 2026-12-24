from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import JobsSettings
from app.core.security import TOKEN_ISSUER
from app.db.base import Base
from app.db.models import Job, OutboxEvent
from app.events.contracts import EVENT_JOB_CLOSED, EVENT_JOB_CREATED, EVENT_JOB_UPDATED
from app.events.outbox_relay import OutboxRelay
from app.main import create_app
from app.repositories.job_repository import JobRepository

TEST_SECRET = "test-only-jwt-secret-value-at-least-32-chars"
VALID_DESCRIPTION = (
    "Design, build, and maintain reliable microservices and APIs for our recruitment platform."
)


def _make_token(*, user_id: UUID | None = None, role: str = "Employer") -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(user_id or uuid4()),
            "email": f"{role.lower()}@example.test",
            "role": role,
            "iss": TOKEN_ISSUER,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=60)).timestamp()),
        },
        TEST_SECRET,
        algorithm="HS256",
    )


def _create_test_env():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    settings = JobsSettings(
        database_url="sqlite+pysqlite:///:memory:",
        broker_url="amqp://guest:guest@broker:5672/%2F",
        jwt_secret=TEST_SECRET,
        enable_outbox_relay=False,
    )
    app = create_app(settings=settings, engine=engine)
    return app, engine


def _valid_job_payload(**overrides) -> dict:
    payload = {
        "title": "Senior Backend Engineer",
        "company_name": "Acme Labs",
        "description": VALID_DESCRIPTION,
        "location": "Ferrara, Italy",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
    }
    payload.update(overrides)
    return payload


def test_employer_creates_edits_and_closes_job_with_outbox_events() -> None:
    app, engine = _create_test_env()
    employer_id = uuid4()
    token = _make_token(user_id=employer_id, role="Employer")
    headers = {"Authorization": f"Bearer {token}"}

    with TestClient(app) as client:
        create_resp = client.post("/api/jobs", json=_valid_job_payload(), headers=headers)
        assert create_resp.status_code == 201
        created = create_resp.json()
        assert created["employer_id"] == str(employer_id)
        assert created["status"] == "Published"
        assert created["title"] == "Senior Backend Engineer"
        assert created["created_at"].endswith(("Z", "+00:00"))
        assert created["updated_at"].endswith(("Z", "+00:00"))

        job_id = created["id"]
        detail_resp = client.get(f"/api/jobs/{job_id}")
        assert detail_resp.status_code == 200
        assert detail_resp.json()["description"] == VALID_DESCRIPTION

        update_resp = client.patch(
            f"/api/jobs/{job_id}",
            json={"title": "Staff Backend Engineer", "work_mode": "Remote"},
            headers=headers,
        )
        assert update_resp.status_code == 200
        assert update_resp.json()["title"] == "Staff Backend Engineer"
        assert update_resp.json()["work_mode"] == "Remote"
        assert update_resp.json()["status"] == "Published"

        close_resp = client.patch(
            f"/api/jobs/{job_id}",
            json={"status": "Closed"},
            headers=headers,
        )
        assert close_resp.status_code == 200
        assert close_resp.json()["status"] == "Closed"

        # Closed job is excluded from public search and returns 404 for public/non-owner detail
        public_list = client.get("/api/jobs")
        assert public_list.status_code == 200
        assert public_list.json()["total"] == 0
        assert public_list.json()["items"] == []

        assert client.get(f"/api/jobs/{job_id}").status_code == 404
        assert (
            client.get(
                f"/api/jobs/{job_id}",
                headers={"Authorization": f"Bearer {_make_token(role='Candidate')}"},
            ).status_code
            == 404
        )
        assert (
            client.get(
                f"/api/jobs/{job_id}",
                headers={"Authorization": f"Bearer {_make_token(role='Employer')}"},
            ).status_code
            == 404
        )

        # Owning employer can still load closed job details and sees it in their listing
        owner_detail = client.get(f"/api/jobs/{job_id}", headers=headers)
        assert owner_detail.status_code == 200
        assert owner_detail.json()["status"] == "Closed"

        employer_list = client.get("/api/employer/jobs", headers=headers)
        assert employer_list.status_code == 200
        assert employer_list.json()["total"] == 1
        assert employer_list.json()["items"][0]["status"] == "Closed"

    # Verify transactional outbox recorded created, updated, and closed events
    session_factory = sessionmaker(bind=engine)
    with session_factory() as session:
        events = list(
            session.scalars(select(OutboxEvent).order_by(OutboxEvent.occurred_at.asc())).all()
        )
        assert [event.event_type for event in events] == [
            EVENT_JOB_CREATED,
            EVENT_JOB_UPDATED,
            EVENT_JOB_CLOSED,
        ]
        assert events[-1].payload["status"] == "Closed"

    engine.dispose()


def test_role_authorization_and_employer_ownership_enforced() -> None:
    app, engine = _create_test_env()
    owner_id = uuid4()
    other_employer_id = uuid4()
    owner_headers = {"Authorization": f"Bearer {_make_token(user_id=owner_id, role='Employer')}"}
    other_headers = {
        "Authorization": f"Bearer {_make_token(user_id=other_employer_id, role='Employer')}"
    }
    candidate_headers = {"Authorization": f"Bearer {_make_token(role='Candidate')}"}

    with TestClient(app) as client:
        # Unauthenticated cannot create or list employer jobs
        assert client.post("/api/jobs", json=_valid_job_payload()).status_code == 401
        assert client.get("/api/employer/jobs").status_code == 401

        # Candidate cannot create or list employer jobs
        assert (
            client.post(
                "/api/jobs", json=_valid_job_payload(), headers=candidate_headers
            ).status_code
            == 403
        )
        assert client.get("/api/employer/jobs", headers=candidate_headers).status_code == 403

        # Owner creates a job
        created = client.post("/api/jobs", json=_valid_job_payload(), headers=owner_headers).json()
        job_id = created["id"]

        # Candidate cannot modify job
        assert (
            client.patch(
                f"/api/jobs/{job_id}",
                json={"title": "Hijacked Title"},
                headers=candidate_headers,
            ).status_code
            == 403
        )

        # Another employer cannot modify or close owner's job
        assert (
            client.patch(
                f"/api/jobs/{job_id}",
                json={"status": "Closed"},
                headers=other_headers,
            ).status_code
            == 403
        )

        # Other employer's list does not include owner's job
        other_list = client.get("/api/employer/jobs", headers=other_headers)
        assert other_list.status_code == 200
        assert other_list.json()["total"] == 0

    engine.dispose()


@pytest.mark.parametrize(
    "bad_overrides",
    [
        {"title": "ab"},
        {"title": "   "},
        {"title": "x" * 121},
        {"company_name": "A"},
        {"description": "Too short description."},
        {"location": "X"},
        {"work_mode": "Anywhere"},
        {"employment_type": "Contract"},
    ],
)
def test_create_job_validation_returns_422(bad_overrides: dict) -> None:
    app, engine = _create_test_env()
    headers = {"Authorization": f"Bearer {_make_token(role='Employer')}"}

    with TestClient(app) as client:
        resp = client.post(
            "/api/jobs", json=_valid_job_payload(**bad_overrides), headers=headers
        )

    assert resp.status_code == 422
    engine.dispose()


def test_missing_job_returns_404_and_invalid_patch_returns_422() -> None:
    app, engine = _create_test_env()
    headers = {"Authorization": f"Bearer {_make_token(role='Employer')}"}

    with TestClient(app) as client:
        assert client.get(f"/api/jobs/{uuid4()}").status_code == 404
        assert client.get("/api/jobs/not-a-uuid").status_code == 404
        assert (
            client.patch(f"/api/jobs/{uuid4()}", json={"status": "Closed"}, headers=headers)
            .status_code
            == 404
        )

        created = client.post("/api/jobs", json=_valid_job_payload(), headers=headers).json()
        assert (
            client.patch(
                f"/api/jobs/{created['id']}",
                json={"title": None},
                headers=headers,
            ).status_code
            == 422
        )

    engine.dispose()


def test_public_search_filters_sorting_and_pagination() -> None:
    app, engine = _create_test_env()
    employer_id = uuid4()
    session_factory = sessionmaker(bind=engine)
    base_time = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)

    # Seed 13 jobs: 12 Published + 1 Closed with deterministic timestamps
    with session_factory() as session:
        records = [
            Job(
                employer_id=employer_id,
                title=f"Software Engineer #{i:02d}",
                company_name="Nordic Tech" if i % 2 == 0 else "Alpine Systems",
                description=VALID_DESCRIPTION,
                location="Milan, Italy" if i % 3 == 0 else "Berlin, Germany",
                work_mode="Remote" if i % 2 == 0 else "On-site",
                employment_type="Full-time" if i < 10 else "Internship",
                status="Published",
                created_at=base_time + timedelta(minutes=i),
                updated_at=base_time + timedelta(minutes=i),
            )
            for i in range(1, 13)
        ]
        records.append(
            Job(
                employer_id=employer_id,
                title="Closed Nordic Role",
                company_name="Nordic Tech",
                description=VALID_DESCRIPTION,
                location="Milan, Italy",
                work_mode="Remote",
                employment_type="Full-time",
                status="Closed",
                created_at=base_time + timedelta(minutes=99),
                updated_at=base_time + timedelta(minutes=99),
            )
        )
        session.add_all(records)
        session.commit()

    with TestClient(app) as client:
        # Default pagination: 10 per page, newest first, closed excluded
        page1 = client.get("/api/jobs")
        assert page1.status_code == 200
        p1_body = page1.json()
        assert p1_body["page"] == 1
        assert p1_body["page_size"] == 10
        assert p1_body["total"] == 12
        assert len(p1_body["items"]) == 10
        assert p1_body["items"][0]["title"] == "Software Engineer #12"
        assert p1_body["items"][-1]["title"] == "Software Engineer #03"

        page2 = client.get("/api/jobs?page=2&page_size=10")
        assert page2.status_code == 200
        p2_body = page2.json()
        assert len(p2_body["items"]) == 2
        assert p2_body["items"][0]["title"] == "Software Engineer #02"
        assert p2_body["items"][1]["title"] == "Software Engineer #01"

        # No duplicates or omissions across pages
        all_ids = [item["id"] for item in p1_body["items"] + p2_body["items"]]
        assert len(all_ids) == len(set(all_ids)) == 12

        # Case-insensitive search on company_name + location + work_mode + employment_type
        filtered = client.get(
            "/api/jobs",
            params={
                "q": "nordic",
                "location": "milan",
                "work_mode": "Remote",
                "employment_type": "Full-time",
            },
        )
        assert filtered.status_code == 200
        assert filtered.json()["total"] == 1
        assert filtered.json()["items"][0]["title"] == "Software Engineer #06"

        # Invalid pagination and filter values return 422
        assert client.get("/api/jobs?page=0").status_code == 422
        assert client.get("/api/jobs?page_size=0").status_code == 422
        assert client.get("/api/jobs?work_mode=Invalid").status_code == 422
        assert client.get("/api/jobs?employment_type=Invalid").status_code == 422

    engine.dispose()


def test_outbox_relay_retries_after_broker_failure_and_marks_published() -> None:
    app, engine = _create_test_env()
    session_factory = sessionmaker(bind=engine)
    repo = JobRepository(session_factory)
    repo.create_with_outbox(
        employer_id=uuid4(),
        title="Platform Architect",
        company_name="Acme Labs",
        description=VALID_DESCRIPTION,
        location="Remote",
        work_mode="Remote",
        employment_type="Full-time",
    )

    published_events = []
    should_fail = True

    class FlakyPublisher:
        def publish(self, envelope) -> None:
            if should_fail:
                raise ConnectionError("broker temporarily down")
            published_events.append(envelope)

    relay = OutboxRelay(job_repository=repo, publisher=FlakyPublisher())
    assert relay.relay_pending_once() == 0
    pending_after_fail = repo.list_unpublished_outbox()
    assert len(pending_after_fail) == 1
    assert pending_after_fail[0].attempts == 1

    should_fail = False
    assert relay.relay_pending_once() == 1
    assert repo.list_unpublished_outbox() == []
    assert len(published_events) == 1
    assert published_events[0].event_type == EVENT_JOB_CREATED
    assert published_events[0].payload["title"] == "Platform Architect"

    engine.dispose()
