"""Integration tests for job posting, management, ownership, search, and pagination."""

from datetime import UTC, datetime, timedelta
from typing import Any, cast

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.db.models import Job


def _register_and_login(client: TestClient, email: str, role: str) -> tuple[int, str]:
    reg_res = client.post(
        "/api/auth/register",
        json={"email": email, "password": "ValidPassword123", "role": role},
    )
    assert reg_res.status_code == 201
    user_id = int(reg_res.json()["id"])

    login_res = client.post(
        "/api/auth/login",
        json={"email": email, "password": "ValidPassword123"},
    )
    assert login_res.status_code == 200
    return user_id, str(login_res.json()["access_token"])


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _sample_job_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "title": "Senior Python Engineer",
        "company_name": "Acme Tech",
        "description": "Design and maintain FastAPI services and PostgreSQL data models.",
        "location": "Berlin, Germany",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
    }
    payload.update(overrides)
    return payload


def test_create_job_requires_employer_and_validates_fields(api_client: TestClient) -> None:
    _, cand_token = _register_and_login(api_client, "cand@example.test", "Candidate")
    emp_id, emp_token = _register_and_login(api_client, "owner@example.test", "Employer")

    # Unauthenticated -> 401
    assert api_client.post("/api/jobs", json=_sample_job_payload()).status_code == 401

    # Candidate -> 403
    assert (
        api_client.post(
            "/api/jobs",
            json=_sample_job_payload(),
            headers=_auth_header(cand_token),
        ).status_code
        == 403
    )

    # Validation errors -> 422
    invalid_cases = [
        _sample_job_payload(title="AB"),
        _sample_job_payload(title="   "),
        _sample_job_payload(title="x" * 121),
        _sample_job_payload(company_name="A"),
        _sample_job_payload(description="Too short"),
        _sample_job_payload(location="X"),
        _sample_job_payload(work_mode="Telecommute"),
        _sample_job_payload(employment_type="Contract"),
    ]
    for bad_payload in invalid_cases:
        res = api_client.post("/api/jobs", json=bad_payload, headers=_auth_header(emp_token))
        assert res.status_code == 422

    # Valid creation -> 201
    create_res = api_client.post(
        "/api/jobs",
        json=_sample_job_payload(title="  Senior Python Engineer  "),
        headers=_auth_header(emp_token),
    )
    assert create_res.status_code == 201
    body = create_res.json()
    assert body["employer_id"] == emp_id
    assert body["title"] == "Senior Python Engineer"
    assert body["status"] == "Published"
    assert datetime.fromisoformat(body["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(body["updated_at"]).tzinfo is not None


def test_update_and_close_job_enforces_ownership_and_updates_public_visibility(
    api_client: TestClient,
) -> None:
    _, cand_token = _register_and_login(api_client, "cand2@example.test", "Candidate")
    _, owner_token = _register_and_login(api_client, "owner1@example.test", "Employer")
    _, other_token = _register_and_login(api_client, "owner2@example.test", "Employer")

    job = api_client.post(
        "/api/jobs",
        json=_sample_job_payload(),
        headers=_auth_header(owner_token),
    ).json()
    job_id = job["id"]

    # Unauthenticated -> 401
    assert api_client.patch(f"/api/jobs/{job_id}", json={"title": "New Title"}).status_code == 401

    # Candidate -> 403
    assert (
        api_client.patch(
            f"/api/jobs/{job_id}",
            json={"title": "New Title"},
            headers=_auth_header(cand_token),
        ).status_code
        == 403
    )

    # Other employer -> 403
    assert (
        api_client.patch(
            f"/api/jobs/{job_id}",
            json={"title": "Other Employer Edit"},
            headers=_auth_header(other_token),
        ).status_code
        == 403
    )

    # Missing job -> 404
    assert (
        api_client.patch(
            "/api/jobs/999999",
            json={"title": "Ghost Job"},
            headers=_auth_header(owner_token),
        ).status_code
        == 404
    )

    # Explicit null value -> 422
    assert (
        api_client.patch(
            f"/api/jobs/{job_id}",
            json={"title": None},
            headers=_auth_header(owner_token),
        ).status_code
        == 422
    )

    # Owner edit -> 200
    patch_res = api_client.patch(
        f"/api/jobs/{job_id}",
        json={"title": "Staff Python Engineer", "work_mode": "Remote"},
        headers=_auth_header(owner_token),
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["title"] == "Staff Python Engineer"
    assert patch_res.json()["work_mode"] == "Remote"
    assert patch_res.json()["status"] == "Published"

    # Public search shows published job
    public_before = api_client.get("/api/jobs").json()
    assert public_before["total"] == 1

    # Owner closes job -> removed from public search, retained in employer list
    close_res = api_client.patch(
        f"/api/jobs/{job_id}",
        json={"status": "Closed"},
        headers=_auth_header(owner_token),
    )
    assert close_res.status_code == 200
    assert close_res.json()["status"] == "Closed"

    public_after = api_client.get("/api/jobs").json()
    assert public_after["total"] == 0
    assert public_after["items"] == []

    # Closed jobs are excluded from public details (404 for guests/non-owners),
    # while remaining accessible to the owning employer
    assert api_client.get(f"/api/jobs/{job_id}").status_code == 404
    assert (
        api_client.get(f"/api/jobs/{job_id}", headers=_auth_header(cand_token)).status_code
        == 404
    )
    assert (
        api_client.get(f"/api/jobs/{job_id}", headers=_auth_header(other_token)).status_code
        == 404
    )
    owner_detail_res = api_client.get(
        f"/api/jobs/{job_id}", headers=_auth_header(owner_token)
    )
    assert owner_detail_res.status_code == 200
    assert owner_detail_res.json()["status"] == "Closed"
    assert api_client.get("/api/jobs/999999").status_code == 404

    # Employer listing includes both Published and Closed owned jobs only
    emp_list = api_client.get("/api/employer/jobs", headers=_auth_header(owner_token)).json()
    assert emp_list["total"] == 1
    assert emp_list["items"][0]["id"] == job_id
    assert emp_list["items"][0]["status"] == "Closed"

    other_list = api_client.get("/api/employer/jobs", headers=_auth_header(other_token)).json()
    assert other_list["total"] == 0

    assert api_client.get("/api/employer/jobs").status_code == 401
    assert (
        api_client.get("/api/employer/jobs", headers=_auth_header(cand_token)).status_code == 403
    )


def test_public_search_filters_ordering_and_pagination(api_client: TestClient) -> None:
    _, emp_token = _register_and_login(api_client, "search-emp@example.test", "Employer")

    created_ids: list[int] = []
    # Create 12 jobs for pagination, ordering, and multi-filter tests
    jobs_to_create = [
        _sample_job_payload(
            title="Frontend React Engineer",
            company_name="Alpha Studio",
            location="Berlin, Germany",
            work_mode="Remote",
            employment_type="Full-time",
        ),
        _sample_job_payload(
            title="Data Analyst Intern",
            company_name="Beta Corp",
            location="Milan, Italy",
            work_mode="On-site",
            employment_type="Internship",
        ),
        _sample_job_payload(
            title="Platform Python Lead",
            company_name="Berlin Cloud Systems",
            location="Munich, Germany",
            work_mode="Hybrid",
            employment_type="Part-time",
        ),
    ]
    for i in range(9):
        jobs_to_create.append(
            _sample_job_payload(
                title=f"Support Specialist {i + 1}",
                company_name="Gamma Services",
                location="Madrid, Spain",
                work_mode="On-site",
                employment_type="Full-time",
            )
        )

    for payload in jobs_to_create:
        res = api_client.post("/api/jobs", json=payload, headers=_auth_header(emp_token))
        assert res.status_code == 201
        created_ids.append(res.json()["id"])

    # Assign explicit distinct created_at timestamps so newest-first ordering is deterministic
    app = cast(FastAPI, api_client.app)
    session_factory = app.state.session_factory
    base_time = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
    with session_factory() as session:
        for idx, jid in enumerate(created_ids):
            row = session.get(Job, jid)
            assert row is not None
            row.created_at = base_time + timedelta(minutes=idx)
        session.commit()

    # Default pagination: page=1, page_size=10, newest first
    page1 = api_client.get("/api/jobs")
    assert page1.status_code == 200
    p1_body = page1.json()
    assert p1_body["page"] == 1
    assert p1_body["page_size"] == 10
    assert p1_body["total"] == 12
    assert len(p1_body["items"]) == 10

    page2 = api_client.get("/api/jobs", params={"page": 2})
    assert page2.status_code == 200
    p2_body = page2.json()
    assert p2_body["page"] == 2
    assert p2_body["total"] == 12
    assert len(p2_body["items"]) == 2

    observed_ids = [item["id"] for item in p1_body["items"] + p2_body["items"]]
    assert observed_ids == list(reversed(created_ids))

    # Case-insensitive q matches title OR company_name
    by_title = api_client.get("/api/jobs", params={"q": "react"}).json()
    assert by_title["total"] == 1
    assert by_title["items"][0]["title"] == "Frontend React Engineer"

    by_company = api_client.get("/api/jobs", params={"q": "BERLIN CLOUD"}).json()
    assert by_company["total"] == 1
    assert by_company["items"][0]["company_name"] == "Berlin Cloud Systems"

    # Special LIKE wildcard characters should match literally, not as wildcards
    wildcard_search = api_client.get("/api/jobs", params={"q": "%"}).json()
    assert wildcard_search["total"] == 0

    # Combined filters must all be satisfied
    combo = api_client.get(
        "/api/jobs",
        params={
            "location": "berlin",
            "work_mode": "Remote",
            "employment_type": "Full-time",
        },
    ).json()
    assert combo["total"] == 1
    assert combo["items"][0]["title"] == "Frontend React Engineer"

    mismatch_combo = api_client.get(
        "/api/jobs",
        params={
            "location": "berlin",
            "work_mode": "On-site",
        },
    ).json()
    assert mismatch_combo["total"] == 0

    # Invalid pagination and enum values return 422
    assert api_client.get("/api/jobs", params={"page": 0}).status_code == 422
    assert api_client.get("/api/jobs", params={"page_size": 0}).status_code == 422
    assert api_client.get("/api/jobs", params={"page_size": 101}).status_code == 422
    assert api_client.get("/api/jobs", params={"work_mode": "Invalid"}).status_code == 422
    assert api_client.get("/api/jobs", params={"employment_type": "Invalid"}).status_code == 422
