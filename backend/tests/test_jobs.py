"""Tests for M3 job postings, search, filtering, sorting, pagination, and ownership."""

from collections.abc import Generator
from datetime import datetime
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

import applications.data.models  # noqa: F401
import identity.data.models  # noqa: F401
import jobs.data.models  # noqa: F401
from composition.app import create_app
from jobs.public import JobStatus, JobSummary, get_job_summaries_by_ids, get_job_summary
from shared.config import Settings, get_settings
from shared.database import Base, get_db

VALID_DESCRIPTION = (
    "Design and maintain scalable Python backend services and REST APIs with PostgreSQL."
)


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret_key="jobs-test-secret-key-with-sufficient-length-hs256",
        jwt_algorithm="HS256",
        access_token_expire_minutes=60,
    )


@pytest.fixture()
def db_session_factory(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "jobs_test.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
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


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _job_payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "title": "Senior Backend Engineer",
        "company_name": "Acme Tech",
        "description": VALID_DESCRIPTION,
        "location": "Berlin, Germany",
        "work_mode": "Remote",
        "employment_type": "Full-time",
    }
    payload.update(overrides)
    return payload


def test_employer_can_create_edit_close_and_list_own_jobs(client: TestClient) -> None:
    employer_id, employer_token = _register_and_login(client, "owner@example.test", "Employer")

    create_resp = client.post(
        "/api/jobs",
        json=_job_payload(),
        headers=_auth_header(employer_token),
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["employer_id"] == employer_id
    assert created["title"] == "Senior Backend Engineer"
    assert created["status"] == "Published"
    assert datetime.fromisoformat(created["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(created["updated_at"]).tzinfo is not None

    job_id = created["id"]

    # Public details endpoint returns complete job
    detail_resp = client.get(f"/api/jobs/{job_id}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["description"] == VALID_DESCRIPTION

    # Owner can edit fields and close job
    update_resp = client.patch(
        f"/api/jobs/{job_id}",
        json={"title": "Principal Backend Engineer", "work_mode": "Hybrid", "status": "Closed"},
        headers=_auth_header(employer_token),
    )
    assert update_resp.status_code == 200
    updated = update_resp.json()
    assert updated["title"] == "Principal Backend Engineer"
    assert updated["work_mode"] == "Hybrid"
    assert updated["status"] == "Closed"

    # Closed job is excluded from public search and returns 404 on public detail requests
    public_list = client.get("/api/jobs")
    assert public_list.status_code == 200
    assert public_list.json()["total"] == 0
    assert public_list.json()["items"] == []

    assert client.get(f"/api/jobs/{job_id}").status_code == 404

    _, candidate_token = _register_and_login(client, "viewer@example.test", "Candidate")
    assert (
        client.get(f"/api/jobs/{job_id}", headers=_auth_header(candidate_token)).status_code == 404
    )

    _, other_emp_token = _register_and_login(client, "otheremp@example.test", "Employer")
    assert (
        client.get(f"/api/jobs/{job_id}", headers=_auth_header(other_emp_token)).status_code == 404
    )

    # Owning employer can still view their own closed job details
    owner_detail = client.get(f"/api/jobs/{job_id}", headers=_auth_header(employer_token))
    assert owner_detail.status_code == 200
    assert owner_detail.json()["status"] == "Closed"

    # Employer listing still includes closed jobs
    employer_list = client.get("/api/employer/jobs", headers=_auth_header(employer_token))
    assert employer_list.status_code == 200
    assert employer_list.json()["total"] == 1
    assert employer_list.json()["items"][0]["id"] == job_id
    assert employer_list.json()["items"][0]["status"] == "Closed"


def test_authorization_and_ownership_rules(client: TestClient) -> None:
    _, owner_token = _register_and_login(client, "owner@example.test", "Employer")
    _, other_employer_token = _register_and_login(client, "other@example.test", "Employer")
    _, candidate_token = _register_and_login(client, "candidate@example.test", "Candidate")

    # Unauthenticated requests fail with 401
    assert client.post("/api/jobs", json=_job_payload()).status_code == 401
    assert client.get("/api/employer/jobs").status_code == 401

    # Candidate cannot create jobs or access employer listing
    assert (
        client.post(
            "/api/jobs",
            json=_job_payload(),
            headers=_auth_header(candidate_token),
        ).status_code
        == 403
    )
    assert (
        client.get("/api/employer/jobs", headers=_auth_header(candidate_token)).status_code == 403
    )

    job_id = client.post(
        "/api/jobs",
        json=_job_payload(),
        headers=_auth_header(owner_token),
    ).json()["id"]

    # Unauthenticated PATCH -> 401
    assert client.patch(f"/api/jobs/{job_id}", json={"status": "Closed"}).status_code == 401

    # Candidate PATCH -> 403
    assert (
        client.patch(
            f"/api/jobs/{job_id}",
            json={"status": "Closed"},
            headers=_auth_header(candidate_token),
        ).status_code
        == 403
    )

    # Other employer PATCH -> 403
    assert (
        client.patch(
            f"/api/jobs/{job_id}",
            json={"title": "Hijacked Title"},
            headers=_auth_header(other_employer_token),
        ).status_code
        == 403
    )

    # Other employer's listing only contains their own jobs
    other_list = client.get("/api/employer/jobs", headers=_auth_header(other_employer_token))
    assert other_list.status_code == 200
    assert other_list.json()["total"] == 0

    # Nonexistent job -> 404
    assert client.get("/api/jobs/999999").status_code == 404
    assert (
        client.patch(
            "/api/jobs/999999",
            json={"status": "Closed"},
            headers=_auth_header(owner_token),
        ).status_code
        == 404
    )


@pytest.mark.parametrize(
    "bad_overrides",
    [
        {"title": "AB"},  # too short (< 3)
        {"title": "   "},  # whitespace only
        {"title": "X" * 121},  # too long (> 120)
        {"company_name": "A"},  # too short (< 2)
        {"description": "Too short description"},  # < 30 chars
        {"location": "A"},  # < 2 chars
        {"work_mode": "Anywhere"},  # invalid enum
        {"employment_type": "Contractor"},  # invalid enum
    ],
)
def test_job_creation_validation_returns_422(
    client: TestClient,
    bad_overrides: dict[str, object],
) -> None:
    _, employer_token = _register_and_login(client, "val@example.test", "Employer")
    resp = client.post(
        "/api/jobs",
        json=_job_payload(**bad_overrides),
        headers=_auth_header(employer_token),
    )
    assert resp.status_code == 422


def test_job_patch_rejects_null_and_invalid_values(client: TestClient) -> None:
    _, employer_token = _register_and_login(client, "patchval@example.test", "Employer")
    job_id = client.post(
        "/api/jobs",
        json=_job_payload(),
        headers=_auth_header(employer_token),
    ).json()["id"]

    assert (
        client.patch(
            f"/api/jobs/{job_id}",
            json={"title": None},
            headers=_auth_header(employer_token),
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/jobs/{job_id}",
            json={"status": "Archived"},
            headers=_auth_header(employer_token),
        ).status_code
        == 422
    )


def test_public_search_filters_sorting_and_pagination(client: TestClient) -> None:
    _, employer_token = _register_and_login(client, "search@example.test", "Employer")

    # Create 12 published jobs plus 1 closed job
    created_ids: list[int] = []
    for index in range(1, 13):
        resp = client.post(
            "/api/jobs",
            json=_job_payload(
                title=f"Software Engineer #{index}",
                company_name="Nordic Labs" if index % 2 == 0 else "Alpine Systems",
                location="Munich, Germany" if index % 3 == 0 else "Zurich, Switzerland",
                work_mode="Remote" if index % 2 == 0 else "On-site",
                employment_type="Full-time" if index <= 10 else "Internship",
            ),
            headers=_auth_header(employer_token),
        )
        assert resp.status_code == 201
        created_ids.append(resp.json()["id"])

    closed_id = client.post(
        "/api/jobs",
        json=_job_payload(title="Closed Software Engineer", company_name="Nordic Labs"),
        headers=_auth_header(employer_token),
    ).json()["id"]
    client.patch(
        f"/api/jobs/{closed_id}",
        json={"status": "Closed"},
        headers=_auth_header(employer_token),
    )

    # Default pagination: page=1, page_size=10, newest first, closed excluded
    page1 = client.get("/api/jobs")
    assert page1.status_code == 200
    body1 = page1.json()
    assert body1["page"] == 1
    assert body1["page_size"] == 10
    assert body1["total"] == 12
    assert len(body1["items"]) == 10
    assert body1["items"][0]["id"] == created_ids[-1]

    page2 = client.get("/api/jobs", params={"page": 2})
    assert page2.status_code == 200
    body2 = page2.json()
    assert body2["page"] == 2
    assert body2["page_size"] == 10
    assert body2["total"] == 12
    assert len(body2["items"]) == 2

    # No omissions or duplicates across pages
    all_returned_ids = [item["id"] for item in body1["items"]] + [
        item["id"] for item in body2["items"]
    ]
    assert all_returned_ids == list(reversed(created_ids))
    assert closed_id not in all_returned_ids

    # Case-insensitive company search + location + work_mode + employment_type combined
    filtered = client.get(
        "/api/jobs",
        params={
            "q": "nordic",
            "location": "MUNICH",
            "work_mode": "Remote",
            "employment_type": "Full-time",
        },
    )
    assert filtered.status_code == 200
    filtered_items = filtered.json()["items"]
    # Among indices 1..10: even (Nordic/Remote) AND multiple of 3 (Munich) => index 6
    assert filtered.json()["total"] == 1
    assert filtered_items[0]["title"] == "Software Engineer #6"

    # Case-insensitive title search
    title_search = client.get("/api/jobs", params={"q": "ENGINEER #12"})
    assert title_search.status_code == 200
    assert title_search.json()["total"] == 1
    assert title_search.json()["items"][0]["employment_type"] == "Internship"

    # Invalid pagination & enum filters return 422
    assert client.get("/api/jobs", params={"page": 0}).status_code == 422
    assert client.get("/api/jobs", params={"page_size": 0}).status_code == 422
    assert client.get("/api/jobs", params={"page_size": -5}).status_code == 422
    assert client.get("/api/jobs", params={"work_mode": "Invalid"}).status_code == 422
    assert client.get("/api/jobs", params={"employment_type": "Invalid"}).status_code == 422


def test_jobs_public_interface_returns_safe_summaries(
    client: TestClient,
    db_session_factory: sessionmaker[Session],
) -> None:
    employer_id, employer_token = _register_and_login(client, "pubjob@example.test", "Employer")
    created = client.post(
        "/api/jobs",
        json=_job_payload(title="Platform Architect"),
        headers=_auth_header(employer_token),
    ).json()

    with db_session_factory() as session:
        summary = get_job_summary(session, created["id"])
        assert summary == JobSummary(
            id=created["id"],
            employer_id=employer_id,
            title="Platform Architect",
            status=JobStatus.PUBLISHED,
        )
        assert not hasattr(summary, "description")

        batch = get_job_summaries_by_ids(session, [created["id"], 999999])
        assert batch == {created["id"]: summary}
        assert get_job_summary(session, 999999) is None
