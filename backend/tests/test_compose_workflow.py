"""External runner only. Black-box regression on a fresh, disposable Compose project."""

import os
import shutil
import subprocess
from pathlib import Path
from uuid import uuid4

import httpx2
import pytest

ROOT = Path(__file__).resolve().parents[2]
pytestmark = pytest.mark.skipif(
    os.environ.get("JOBBOARD_TEST_COMPOSE") != "1",
    reason="Deferred to external evaluation",
)


@pytest.fixture
def stack(tmp_path):
    project = f"jobboard-m5-{uuid4().hex}"
    config = tmp_path / ".env"
    shutil.copyfile(ROOT / ".env.example", config)
    # Ephemeral loopback ports allow independent projects to run concurrently.
    env = os.environ | {
        "FRONTEND_PORT": "0",
        "BACKEND_PORT": "0",
        "POSTGRES_PASSWORD": uuid4().hex,
    }

    def compose(*args):
        return subprocess.run(
            [
                "docker",
                "compose",
                "--project-name",
                project,
                "--env-file",
                str(config),
                "-f",
                str(ROOT / "compose.yaml"),
                *args,
            ],
            cwd=ROOT,
            env=env,
            check=True,
            stdout=subprocess.PIPE,
            text=True,
        ).stdout.strip()

    try:
        compose("config", "--quiet")
        compose("up", "--build", "-d", "--wait")
        yield compose
    finally:
        # Only the unique project created by this fixture is removed.
        compose("down", "--volumes", "--rmi", "local")


def endpoint(compose, service, port):
    binding = compose("port", service, str(port))
    host, _, published = binding.rpartition(":")
    assert host == "127.0.0.1" and int(published) > 0, binding
    return f"http://{binding}"


def login(client, email, password):
    response = client.post(
        "/api/auth/login", json={"email": email, "password": password}
    )
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def test_complete_workflow_across_restart_outage_and_recreation(stack):
    password = uuid4().hex
    job_fields = {
        "title": "Service designer",
        "company_name": "Ferrara Studio",
        "description": "Work with local teams to design accessible public services.",
        "location": "Ferrara",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
    }
    submission = {
        "cover_letter": "I design and test public services with local communities.",
        "resume_url": "https://example.test/candidate.pdf",
    }
    candidate_email = "candidate@example.test"
    owner_email = "owner@example.test"

    with httpx2.Client(
        base_url=endpoint(stack, "frontend", 80), timeout=12, trust_env=False
    ) as client:
        assert client.get("/jobs").status_code == 200
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/jobs").json() == {
            "items": [],
            "page": 1,
            "page_size": 10,
            "total": 0,
        }
        for email, role in [
            (owner_email, "Employer"),
            (candidate_email, "Candidate"),
            ("other@example.test", "Employer"),
            ("second@example.test", "Candidate"),
        ]:
            result = client.post(
                "/api/auth/register",
                json={"email": email, "role": role, "password": password},
            )
            assert result.status_code == 201
            assert result.json()["email"] == email and result.json()["role"] == role
            assert (
                "password" not in result.json() and "password_hash" not in result.json()
            )

        owner = login(client, owner_email, password)
        candidate = login(client, candidate_email, password)
        other = login(client, "other@example.test", password)
        second = login(client, "second@example.test", password)
        assert (
            client.get("/api/auth/me", headers=candidate).json()["email"]
            == candidate_email
        )
        assert client.post("/api/jobs", json=job_fields).status_code == 401
        assert (
            client.post("/api/jobs", headers=candidate, json=job_fields).status_code
            == 403
        )
        assert (
            client.post(
                "/api/jobs", headers=owner, json=job_fields | {"title": "X"}
            ).status_code
            == 422
        )
        result = client.post("/api/jobs", headers=owner, json=job_fields)
        assert result.status_code == 201
        job = result.json()
        posting = f"/api/jobs/{job['id']}"
        applicants = posting + "/applications"
        assert client.get(posting).json() == job
        assert (
            client.patch(posting, headers=other, json={"status": "Closed"}).status_code
            == 403
        )
        filters = {
            "q": "STUDIO",
            "location": "erra",
            "employment_type": "Full-time",
            "work_mode": "Hybrid",
        }
        assert client.get("/api/jobs", params=filters).json()["items"] == [job]
        result = client.post(applicants, headers=candidate, json=submission)
        assert result.status_code == 201
        entry = result.json()
        assert entry["status"] == "Submitted" and entry["job_id"] == job["id"]
        assert (
            client.post(applicants, headers=candidate, json=submission).status_code
            == 409
        )
        assert client.get("/api/me/applications", headers=second).json()["total"] == 0
        assert client.get(applicants, headers=other).status_code == 403
        status_path = f"/api/applications/{entry['id']}/status"
        assert (
            client.patch(
                status_path, headers=other, json={"status": "Rejected"}
            ).status_code
            == 403
        )

        stack("restart", "backend")
        stack("up", "-d", "--wait")
        candidate = login(client, candidate_email, password)
        owner = login(client, owner_email, password)
        assert client.get("/api/me/applications", headers=candidate).json()[
            "items"
        ] == [entry | {"job_title": job["title"]}]

        stack("stop", "db")
        with httpx2.Client(
            base_url=endpoint(stack, "backend", 8000), timeout=12, trust_env=False
        ) as direct:
            assert direct.get("/api/health").status_code == 503
        assert client.get("/api/me/applications", headers=candidate).status_code == 503
        stack("up", "-d", "--wait", "db")
        assert client.get("/api/health").status_code == 200
        assert client.get(applicants, headers=owner).json()["items"] == [
            entry | {"candidate_email": candidate_email}
        ]
        result = client.patch(status_path, headers=owner, json={"status": "Reviewed"})
        assert result.status_code == 200
        reviewed = result.json()
        assert reviewed["id"] == entry["id"] and reviewed["status"] == "Reviewed"
        result = client.patch(posting, headers=owner, json={"status": "Closed"})
        assert result.status_code == 200
        closed = result.json()
        assert closed["id"] == job["id"] and closed["status"] == "Closed"

    stack("down")
    stack("up", "-d", "--wait")
    with httpx2.Client(
        base_url=endpoint(stack, "frontend", 80), timeout=12, trust_env=False
    ) as client:
        candidate = login(client, candidate_email, password)
        owner = login(client, owner_email, password)
        second = login(client, "second@example.test", password)
        assert client.get("/api/jobs", params=filters).json()["total"] == 0
        assert client.get("/api/employer/jobs", headers=owner).json()["items"] == [
            closed
        ]
        assert (
            client.post(applicants, headers=second, json=submission).status_code == 409
        )
        assert client.get(applicants, headers=owner).json()["items"] == [
            reviewed | {"candidate_email": candidate_email}
        ]
        assert client.get("/api/me/applications", headers=candidate).json()[
            "items"
        ] == [reviewed | {"job_title": job["title"]}]
