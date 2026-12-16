"""Integration tests for application submission, tracking, review, and retention."""

from datetime import datetime
from typing import Any

from fastapi.testclient import TestClient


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


def _create_job(client: TestClient, employer_token: str, title: str = "Backend Engineer") -> int:
    res = client.post(
        "/api/jobs",
        json={
            "title": title,
            "company_name": "Acme Corp",
            "description": "Build and maintain FastAPI services and PostgreSQL databases.",
            "location": "Berlin, Germany",
            "work_mode": "Hybrid",
            "employment_type": "Full-time",
        },
        headers=_auth_header(employer_token),
    )
    assert res.status_code == 201
    return int(res.json()["id"])


def test_submit_application_validation_roles_and_duplicate_prevention(
    api_client: TestClient,
) -> None:
    _, owner_token = _register_and_login(api_client, "owner@example.test", "Employer")
    cand_id, cand_token = _register_and_login(api_client, "cand@example.test", "Candidate")
    _, cand2_token = _register_and_login(api_client, "cand2@example.test", "Candidate")
    job_id = _create_job(api_client, owner_token)

    valid_payload: dict[str, Any] = {
        "cover_letter": "I have extensive Python, FastAPI, and PostgreSQL experience.",
        "resume_url": "https://example.test/resume.pdf",
    }

    # Unauthenticated -> 401
    assert (
        api_client.post(f"/api/jobs/{job_id}/applications", json=valid_payload).status_code == 401
    )

    # Employer cannot apply -> 403
    assert (
        api_client.post(
            f"/api/jobs/{job_id}/applications",
            json=valid_payload,
            headers=_auth_header(owner_token),
        ).status_code
        == 403
    )

    # Missing job -> 404
    assert (
        api_client.post(
            "/api/jobs/999999/applications",
            json=valid_payload,
            headers=_auth_header(cand_token),
        ).status_code
        == 404
    )

    # Input validation -> 422
    invalid_payloads: list[dict[str, Any]] = [
        {"cover_letter": "Too short"},
        {"cover_letter": " " * 25},
        {"cover_letter": "x" * 1001},
        {"cover_letter": valid_payload["cover_letter"], "resume_url": ""},
        {"cover_letter": valid_payload["cover_letter"], "resume_url": "ftp://example.test/cv.pdf"},
        {"cover_letter": valid_payload["cover_letter"], "resume_url": "/relative/cv.pdf"},
        {"cover_letter": valid_payload["cover_letter"], "resume_url": "javascript:alert(1)"},
        {
            "cover_letter": valid_payload["cover_letter"],
            "resume_url": "https://example.test/my cv.pdf",
        },
    ]
    for bad in invalid_payloads:
        res = api_client.post(
            f"/api/jobs/{job_id}/applications",
            json=bad,
            headers=_auth_header(cand_token),
        )
        assert res.status_code == 422

    # Valid submission -> 201
    create_res = api_client.post(
        f"/api/jobs/{job_id}/applications",
        json=valid_payload,
        headers=_auth_header(cand_token),
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["job_id"] == job_id
    assert created["candidate_id"] == cand_id
    assert created["cover_letter"] == valid_payload["cover_letter"]
    assert created["resume_url"] == valid_payload["resume_url"]
    assert created["status"] == "Submitted"
    assert datetime.fromisoformat(created["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(created["updated_at"]).tzinfo is not None

    # Duplicate application by same candidate -> 409
    dup_res = api_client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": "Trying to submit a second application for the same job."},
        headers=_auth_header(cand_token),
    )
    assert dup_res.status_code == 409

    # Different candidate can apply with omitted resume_url -> 201
    cand2_res = api_client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": "Second candidate applying without an optional resume URL."},
        headers=_auth_header(cand2_token),
    )
    assert cand2_res.status_code == 201
    assert cand2_res.json()["resume_url"] is None


def test_tracking_review_status_updates_and_closed_job_retention(
    api_client: TestClient,
) -> None:
    _, owner_token = _register_and_login(api_client, "owner@example.test", "Employer")
    _, other_emp_token = _register_and_login(api_client, "other@example.test", "Employer")
    _, cand_token = _register_and_login(api_client, "cand@example.test", "Candidate")

    job_id = _create_job(api_client, owner_token, title="Platform Architect")

    app_res = api_client.post(
        f"/api/jobs/{job_id}/applications",
        json={
            "cover_letter": "Excited to lead architecture and reliability initiatives.",
            "resume_url": "http://example.test/profile",
        },
        headers=_auth_header(cand_token),
    )
    assert app_res.status_code == 201
    app_id = int(app_res.json()["id"])

    # Candidate tracks own applications
    assert api_client.get("/api/me/applications").status_code == 401
    assert (
        api_client.get("/api/me/applications", headers=_auth_header(owner_token)).status_code == 403
    )
    assert (
        api_client.get(
            "/api/me/applications",
            params={"page": 0},
            headers=_auth_header(cand_token),
        ).status_code
        == 422
    )

    my_apps = api_client.get("/api/me/applications", headers=_auth_header(cand_token))
    assert my_apps.status_code == 200
    my_body = my_apps.json()
    assert my_body["page"] == 1
    assert my_body["page_size"] == 10
    assert my_body["total"] == 1
    assert my_body["items"][0]["id"] == app_id
    assert my_body["items"][0]["job_title"] == "Platform Architect"
    assert my_body["items"][0]["status"] == "Submitted"

    # Employer views job applicants (authorization + ownership)
    assert api_client.get(f"/api/jobs/{job_id}/applications").status_code == 401
    assert (
        api_client.get(
            f"/api/jobs/{job_id}/applications",
            headers=_auth_header(cand_token),
        ).status_code
        == 403
    )
    assert (
        api_client.get(
            f"/api/jobs/{job_id}/applications",
            headers=_auth_header(other_emp_token),
        ).status_code
        == 403
    )
    assert (
        api_client.get(
            "/api/jobs/999999/applications",
            headers=_auth_header(owner_token),
        ).status_code
        == 404
    )

    applicants = api_client.get(
        f"/api/jobs/{job_id}/applications",
        headers=_auth_header(owner_token),
    )
    assert applicants.status_code == 200
    app_list = applicants.json()
    assert app_list["total"] == 1
    assert app_list["items"][0]["candidate_email"] == "cand@example.test"
    assert app_list["items"][0]["resume_url"] == "http://example.test/profile"

    # Status update authorization & validation
    assert (
        api_client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
        ).status_code
        == 401
    )
    assert (
        api_client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
            headers=_auth_header(cand_token),
        ).status_code
        == 403
    )
    assert (
        api_client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
            headers=_auth_header(other_emp_token),
        ).status_code
        == 403
    )
    assert (
        api_client.patch(
            "/api/applications/999999/status",
            json={"status": "Reviewed"},
            headers=_auth_header(owner_token),
        ).status_code
        == 404
    )
    assert (
        api_client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Accepted"},
            headers=_auth_header(owner_token),
        ).status_code
        == 422
    )

    # Owning employer updates status to Reviewed, and candidate observes updated status
    review_res = api_client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Reviewed"},
        headers=_auth_header(owner_token),
    )
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "Reviewed"

    cand_after_review = api_client.get(
        "/api/me/applications",
        headers=_auth_header(cand_token),
    ).json()
    assert cand_after_review["items"][0]["status"] == "Reviewed"

    # Closing the job rejects new applications (409) while retaining existing applications
    close_res = api_client.patch(
        f"/api/jobs/{job_id}",
        json={"status": "Closed"},
        headers=_auth_header(owner_token),
    )
    assert close_res.status_code == 200

    _, cand3_token = _register_and_login(api_client, "cand3@example.test", "Candidate")
    closed_apply = api_client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": "Trying to submit an application after the job closed."},
        headers=_auth_header(cand3_token),
    )
    assert closed_apply.status_code == 409

    # Candidate and owning employer still retain existing applications after job closure
    cand_retained = api_client.get(
        "/api/me/applications",
        headers=_auth_header(cand_token),
    ).json()
    assert cand_retained["total"] == 1
    assert cand_retained["items"][0]["job_title"] == "Platform Architect"
    assert cand_retained["items"][0]["job_status"] == "Closed"

    emp_retained = api_client.get(
        f"/api/jobs/{job_id}/applications",
        headers=_auth_header(owner_token),
    ).json()
    assert emp_retained["total"] == 1

    # Owner can still update retained application status (e.g. to Rejected)
    reject_res = api_client.patch(
        f"/api/applications/{app_id}/status",
        json={"status": "Rejected"},
        headers=_auth_header(owner_token),
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["status"] == "Rejected"
