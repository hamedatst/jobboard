"""Integration tests for M3 job creation, editing, closure, search, filtering, and pagination."""

from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.db.models  # noqa: F401
from app.core.config import Settings, get_settings
from app.db.base import Base
from app.db.models.application import Application
from app.db.models.job import Job
from app.db.session import get_db
from app.main import create_app

TEST_SECRET_KEY = "unit-test-secret-key-for-m3"

VALID_DESCRIPTION = (
    "We are looking for a skilled engineer to build reliable backend services "
    "and collaborate closely with our product and frontend teams."
)


def _build_client() -> tuple[TestClient, sessionmaker[Session]]:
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
    return TestClient(app), session_factory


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


def _valid_job_payload(**overrides: str) -> dict[str, str]:
    payload = {
        "title": "Senior Python Engineer",
        "company_name": "Acme Labs",
        "description": VALID_DESCRIPTION,
        "location": "Ferrara, Italy",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
    }
    payload.update(overrides)
    return payload


def test_employer_can_create_job_and_defaults_to_published() -> None:
    client, _ = _build_client()
    employer_id, emp_token = _register_and_login(
        client, email="emp1@example.com", role="Employer"
    )
    _, cand_token = _register_and_login(client, email="cand1@example.com", role="Candidate")

    # Unauthenticated -> 401
    assert client.post("/api/jobs", json=_valid_job_payload()).status_code == 401

    # Candidate -> 403
    assert (
        client.post(
            "/api/jobs",
            json=_valid_job_payload(),
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 403
    )

    # Employer -> 201
    resp = client.post(
        "/api/jobs",
        json=_valid_job_payload(),
        headers={"Authorization": f"Bearer {emp_token}"},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert isinstance(body["id"], int)
    assert body["employer_id"] == employer_id
    assert body["title"] == "Senior Python Engineer"
    assert body["company_name"] == "Acme Labs"
    assert body["description"] == VALID_DESCRIPTION
    assert body["location"] == "Ferrara, Italy"
    assert body["work_mode"] == "Hybrid"
    assert body["employment_type"] == "Full-time"
    assert body["status"] == "Published"
    assert datetime.fromisoformat(body["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(body["updated_at"]).tzinfo is not None


@pytest.mark.parametrize(
    "overrides",
    [
        {"title": "ab"},
        {"title": "   "},
        {"title": "x" * 121},
        {"company_name": "A"},
        {"company_name": "x" * 101},
        {"description": "Too short description"},
        {"description": "x" * 5001},
        {"location": "X"},
        {"location": "x" * 101},
        {"work_mode": "Flexible"},
        {"employment_type": "Contract"},
    ],
)
def test_create_job_rejects_invalid_fields_with_422(overrides: dict[str, str]) -> None:
    client, _ = _build_client()
    _, emp_token = _register_and_login(client, email="emp@example.com", role="Employer")

    resp = client.post(
        "/api/jobs",
        json=_valid_job_payload(**overrides),
        headers={"Authorization": f"Bearer {emp_token}"},
    )
    assert resp.status_code == 422


def test_employer_edit_ownership_closure_and_application_retention() -> None:
    client, session_factory = _build_client()
    _, emp1_token = _register_and_login(client, email="emp1@example.com", role="Employer")
    _, emp2_token = _register_and_login(client, email="emp2@example.com", role="Employer")
    cand_id, cand_token = _register_and_login(client, email="cand@example.com", role="Candidate")

    created = client.post(
        "/api/jobs",
        json=_valid_job_payload(),
        headers={"Authorization": f"Bearer {emp1_token}"},
    ).json()
    job_id = created["id"]

    # Seed an application directly to confirm closing a job retains existing applications.
    with session_factory() as db:
        db.add(
            Application(
                job_id=job_id,
                candidate_id=cand_id,
                cover_letter="I am very interested in this opportunity and have relevant skills.",
                status="Submitted",
            )
        )
        db.commit()

    # Unauthenticated -> 401
    assert client.patch(f"/api/jobs/{job_id}", json={"title": "Updated Title"}).status_code == 401

    # Candidate -> 403
    assert (
        client.patch(
            f"/api/jobs/{job_id}",
            json={"title": "Updated Title"},
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 403
    )

    # Another employer -> 403
    assert (
        client.patch(
            f"/api/jobs/{job_id}",
            json={"title": "Hijacked Title"},
            headers={"Authorization": f"Bearer {emp2_token}"},
        ).status_code
        == 403
    )

    # Missing job -> 404
    assert (
        client.patch(
            "/api/jobs/999999",
            json={"title": "Updated Title"},
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 404
    )

    # Explicit null or invalid update -> 422
    assert (
        client.patch(
            f"/api/jobs/{job_id}",
            json={"title": None},
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/jobs/{job_id}",
            json={"status": "Archived"},
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 422
    )

    # Job deletion is excluded from scope -> 405
    assert (
        client.delete(
            f"/api/jobs/{job_id}",
            headers={"Authorization": f"Bearer {emp1_token}"},
        ).status_code
        == 405
    )

    # Owner updates fields -> 200
    updated = client.patch(
        f"/api/jobs/{job_id}",
        json={"title": "Staff Python Engineer", "work_mode": "Remote"},
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert updated.status_code == 200
    assert updated.json()["title"] == "Staff Python Engineer"
    assert updated.json()["work_mode"] == "Remote"
    assert updated.json()["status"] == "Published"

    # Owner closes job -> 200, removed from public search & public detail, kept in employer listing
    closed = client.patch(
        f"/api/jobs/{job_id}",
        json={"status": "Closed"},
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert closed.status_code == 200
    assert closed.json()["status"] == "Closed"

    # Public / non-owner detail requests for a closed job return HTTP 404 (M3-07)
    assert client.get(f"/api/jobs/{job_id}").status_code == 404
    assert (
        client.get(
            f"/api/jobs/{job_id}",
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/jobs/{job_id}",
            headers={"Authorization": f"Bearer {emp2_token}"},
        ).status_code
        == 404
    )

    # Owning employer can still retrieve their closed job details to view or edit it
    owner_detail = client.get(
        f"/api/jobs/{job_id}",
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert owner_detail.status_code == 200
    assert owner_detail.json()["status"] == "Closed"

    public_list = client.get("/api/jobs").json()
    assert public_list["total"] == 0
    assert public_list["items"] == []

    employer_list = client.get(
        "/api/employer/jobs",
        headers={"Authorization": f"Bearer {emp1_token}"},
    )
    assert employer_list.status_code == 200
    assert employer_list.json()["total"] == 1
    assert employer_list.json()["items"][0]["status"] == "Closed"

    # Existing application remains persisted after closing the job
    with session_factory() as db:
        apps = db.execute(select(Application).where(Application.job_id == job_id)).scalars().all()
        assert len(apps) == 1


def test_public_search_filters_sorting_details_and_pagination() -> None:
    client, session_factory = _build_client()
    _, emp1_token = _register_and_login(client, email="emp1@example.com", role="Employer")
    _, emp2_token = _register_and_login(client, email="emp2@example.com", role="Employer")

    # Create distinct jobs
    j1 = client.post(
        "/api/jobs",
        json=_valid_job_payload(
            title="Frontend React Developer",
            company_name="PixelCraft",
            location="Milan, Italy",
            work_mode="Remote",
            employment_type="Full-time",
        ),
        headers={"Authorization": f"Bearer {emp1_token}"},
    ).json()
    j2 = client.post(
        "/api/jobs",
        json=_valid_job_payload(
            title="Data Science Intern",
            company_name="NovaTech",
            location="Bologna, Italy",
            work_mode="Hybrid",
            employment_type="Internship",
        ),
        headers={"Authorization": f"Bearer {emp1_token}"},
    ).json()
    j3 = client.post(
        "/api/jobs",
        json=_valid_job_payload(
            title="Backend FastAPI Engineer",
            company_name="Reactors Inc",
            location="Remote - Europe",
            work_mode="Remote",
            employment_type="Part-time",
        ),
        headers={"Authorization": f"Bearer {emp2_token}"},
    ).json()
    j_closed = client.post(
        "/api/jobs",
        json=_valid_job_payload(
            title="Closed React Role",
            company_name="OldCorp",
            location="Milan, Italy",
            work_mode="Remote",
            employment_type="Full-time",
        ),
        headers={"Authorization": f"Bearer {emp2_token}"},
    ).json()
    client.patch(
        f"/api/jobs/{j_closed['id']}",
        json={"status": "Closed"},
        headers={"Authorization": f"Bearer {emp2_token}"},
    )

    # Space timestamps deterministically to verify newest-first ordering
    base_time = datetime(2026, 12, 15, 10, 0, 0, tzinfo=UTC)
    with session_factory() as db:
        for offset_minutes, jid in enumerate([j1["id"], j2["id"], j3["id"]]):
            row = db.get(Job, jid)
            assert row is not None
            row.created_at = base_time + timedelta(minutes=offset_minutes)
        db.commit()

    # Public listing returns only Published jobs newest-first
    all_public = client.get("/api/jobs")
    assert all_public.status_code == 200
    body = all_public.json()
    assert body["page"] == 1
    assert body["page_size"] == 10
    assert body["total"] == 3
    assert [item["id"] for item in body["items"]] == [j3["id"], j2["id"], j1["id"]]

    # Case-insensitive search matches title OR company_name
    q_react = client.get("/api/jobs", params={"q": "rEaCt"}).json()
    assert [item["id"] for item in q_react["items"]] == [j3["id"], j1["id"]]

    # Combined filters (q + location + work_mode + employment_type)
    combined = client.get(
        "/api/jobs",
        params={
            "q": "react",
            "location": "milan",
            "work_mode": "Remote",
            "employment_type": "Full-time",
        },
    ).json()
    assert combined["total"] == 1
    assert combined["items"][0]["id"] == j1["id"]

    # Job detail endpoint returns complete job or 404
    detail = client.get(f"/api/jobs/{j2['id']}")
    assert detail.status_code == 200
    assert detail.json()["description"] == VALID_DESCRIPTION
    assert client.get("/api/jobs/999999").status_code == 404

    # Invalid filters & pagination -> 422
    assert client.get("/api/jobs", params={"page": 0}).status_code == 422
    assert client.get("/api/jobs", params={"page_size": 0}).status_code == 422
    assert client.get("/api/jobs", params={"page_size": -5}).status_code == 422
    assert client.get("/api/jobs", params={"work_mode": "Invalid"}).status_code == 422
    assert client.get("/api/jobs", params={"employment_type": "Invalid"}).status_code == 422


def test_pagination_does_not_omit_or_duplicate_and_employer_jobs_are_scoped() -> None:
    client, _ = _build_client()
    _, emp1_token = _register_and_login(client, email="emp1@example.com", role="Employer")
    _, emp2_token = _register_and_login(client, email="emp2@example.com", role="Employer")
    _, cand_token = _register_and_login(client, email="cand@example.com", role="Candidate")

    created_ids: list[int] = []
    for idx in range(15):
        resp = client.post(
            "/api/jobs",
            json=_valid_job_payload(title=f"Software Engineer #{idx + 1}"),
            headers={"Authorization": f"Bearer {emp1_token}"},
        )
        assert resp.status_code == 201
        created_ids.append(resp.json()["id"])

    # Emp2 creates 1 job
    emp2_job = client.post(
        "/api/jobs",
        json=_valid_job_payload(title="Employer Two Exclusive Role"),
        headers={"Authorization": f"Bearer {emp2_token}"},
    ).json()

    # Traverse public pages (default page_size=10) -> 16 total, 10 + 6, no overlaps/gaps
    page1 = client.get("/api/jobs", params={"page": 1}).json()
    page2 = client.get("/api/jobs", params={"page": 2}).json()
    assert page1["total"] == 16
    assert page1["page_size"] == 10
    assert len(page1["items"]) == 10
    assert len(page2["items"]) == 6

    seen_ids = [item["id"] for item in page1["items"]] + [item["id"] for item in page2["items"]]
    assert len(seen_ids) == 16
    assert len(set(seen_ids)) == 16
    assert set(seen_ids) == set(created_ids) | {emp2_job["id"]}

    # Employer listing is strictly scoped to own jobs and requires Employer role
    assert client.get("/api/employer/jobs").status_code == 401
    assert (
        client.get(
            "/api/employer/jobs",
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 403
    )

    emp2_list = client.get(
        "/api/employer/jobs",
        headers={"Authorization": f"Bearer {emp2_token}"},
    ).json()
    assert emp2_list["total"] == 1
    assert emp2_list["items"][0]["id"] == emp2_job["id"]
