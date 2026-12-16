"""Live M4 gateway contract for a disposable independently started stack."""

import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import httpx
import pytest


def register(client, role):
    credentials = {
        "email": f"review-{uuid4().hex}@example.test",
        "password": uuid4().hex,
    }
    created = client.post("/api/auth/register", json={**credentials, "role": role})
    assert created.status_code == 201
    token = client.post("/api/auth/login", json=credentials).json()["access_token"]
    return created.json(), {"Authorization": f"Bearer {token}"}


def test_application_submission_review_and_retention():
    url = os.environ.get("JOBBOARD_EVAL_URL")
    if not url:
        pytest.skip("Set JOBBOARD_EVAL_URL to a disposable running gateway")

    with httpx.Client(base_url=url, timeout=10) as client:
        _, owner = register(client, "Employer")
        _, other_owner = register(client, "Employer")
        user, candidate = register(client, "Candidate")
        _, other_candidate = register(client, "Candidate")
        _, late_candidate = register(client, "Candidate")
        title = f"Designer {uuid4().hex}"
        post = client.post(
            "/api/jobs",
            headers=owner,
            json={
                "title": title,
                "company_name": "Studio",
                "description": "Design accessible interfaces for the public sector.",
                "location": "Ferrara",
                "work_mode": "Hybrid",
                "employment_type": "Full-time",
            },
        )
        assert post.status_code == 201
        job_path = f"/api/jobs/{post.json()['id']}"
        path = f"{job_path}/applications"
        track = "/api/me/applications"
        data = {
            "cover_letter": "I have experience developing accessible interfaces.",
            "resume_url": "https://example.test/work.pdf",
        }

        assert client.post(path, json=data).status_code == 401
        assert client.post(path, json=data, headers=owner).status_code == 403
        assert (
            client.post(
                path, json={**data, "resume_url": "relative"}, headers=candidate
            ).status_code
            == 422
        )
        assert client.get(path, headers=candidate).status_code == 403
        start = Barrier(2)

        def submit(_):
            start.wait(timeout=10)
            return client.post(path, headers=candidate, json=data)

        with ThreadPoolExecutor(max_workers=2) as pool:
            submitted = list(pool.map(submit, range(2)))
        assert sorted(r.status_code for r in submitted) == [201, 409]
        application = next(r.json() for r in submitted if r.status_code == 201)
        assert (
            application["candidate_id"] == user["id"]
            and application["status"] == "Submitted"
        )
        assert application["resume_url"] == data["resume_url"]
        assert (
            client.get(
                track, headers=other_candidate, params={"candidate_id": user["id"]}
            ).json()["items"]
            == []
        )
        second = client.post(
            path, headers=other_candidate, json={"cover_letter": data["cover_letter"]}
        )
        assert second.status_code == 201 and second.json()["resume_url"] is None
        first_page = client.get(path, headers=owner, params={"page_size": 1}).json()
        assert (
            first_page["total"] == 2
            and first_page["items"][0]["id"] == second.json()["id"]
        )
        second_page = client.get(
            path, headers=owner, params={"page_size": 1, "page": 2}
        ).json()
        assert second_page["items"][0]["candidate_email"] == user["email"]
        status_path = f"/api/applications/{application['id']}/status"
        for headers in (candidate, other_owner):
            assert (
                client.patch(
                    status_path, json={"status": "Reviewed"}, headers=headers
                ).status_code
                == 403
            )
        assert client.get(path, headers=other_owner).status_code == 403
        assert (
            client.patch(
                status_path, json={"status": "Reviewed"}, headers=owner
            ).json()["status"]
            == "Reviewed"
        )

        assert (
            client.patch(job_path, json={"status": "Closed"}, headers=owner).status_code
            == 200
        )
        # A fresh candidate distinguishes closure rejection from a duplicate conflict.
        assert client.post(path, json=data, headers=late_candidate).status_code == 409
        retained = client.get(track, headers=candidate).json()
        assert (
            retained["total"] == 1 and retained["items"][0]["id"] == application["id"]
        )
        assert (
            retained["items"][0]["job_title"] == title
            and retained["items"][0]["status"] == "Reviewed"
        )
        assert client.get(path, headers=owner).json()["total"] == 2
        assert (
            client.patch(
                status_path, json={"status": "Rejected"}, headers=owner
            ).json()["status"]
            == "Rejected"
        )
        assert (
            client.get(track, headers=candidate).json()["items"][0]["status"]
            == "Rejected"
        )
