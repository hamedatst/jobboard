"""Opt-in job lifecycle and SQL contract on the evaluator's disposable database."""

import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from identity.initialize import initialize as initialize_identity
from jobs.initialize import initialize as initialize_jobs
from main import app
from shared.database import connect


@pytest.mark.skipif(
    os.getenv("JOBBOARD_TEST_POSTGRES") != "1", reason="Deferred to external evaluation"
)
def test_persisted_job_workflows():
    initialize_identity()
    initialize_jobs()
    initialize_jobs()
    tag = uuid4().hex
    company = "Studio " + tag
    emails = []
    with TestClient(app) as client:

        def account(role):
            email = f"jobs-{uuid4().hex}@example.test"
            emails.append(email)
            credentials = {"email": email, "password": "job test password"}
            result = client.post(
                "/api/auth/register", json=credentials | {"role": role}
            )
            assert result.status_code == 201
            token = client.post("/api/auth/login", json=credentials).json()[
                "access_token"
            ]
            return {"Authorization": f"Bearer {token}"}

        try:
            owner, other, candidate = (
                account("Employer"),
                account("Employer"),
                account("Candidate"),
            )
            fields = {
                "company_name": company,
                "title": "Design researcher",
                "description": "Study workplace needs and improve service design.",
                "work_mode": "Hybrid",
                "employment_type": "Full-time",
                "location": "Ferrara",
            }
            assert (
                client.post("/api/jobs", json=fields, headers=candidate).status_code
                == 403
            )
            ids = []
            for location in ("Ferrara", "Ferrara", "Rome"):
                result = client.post(
                    "/api/jobs", json=fields | {"location": location}, headers=owner
                )
                assert (
                    result.status_code == 201 and result.json()["status"] == "Published"
                )
                ids.append(result.json()["id"])
            # Force a tie to verify the secondary ordering across adjacent pages.
            with connect() as db:
                db.execute(
                    "UPDATE jobs SET created_at = now() WHERE company_name = %s",
                    (company,),
                )
            params = {
                "q": tag.upper(),
                "location": "ERRA",
                "work_mode": "Hybrid",
                "employment_type": "Full-time",
                "page_size": 1,
            }
            for page, expected in [(1, ids[1]), (2, ids[0])]:
                result = client.get("/api/jobs", params=params | {"page": page}).json()
                assert result["total"] == 2 and [
                    row["id"] for row in result["items"]
                ] == [expected]
            assert (
                client.get("/api/jobs", params=params | {"work_mode": "Remote"}).json()[
                    "items"
                ]
                == []
            )
            path = f"/api/jobs/{ids[0]}"
            assert (
                client.patch(path, json={"status": "Closed"}, headers=other).status_code
                == 403
            )
            assert client.get("/api/employer/jobs", headers=other).json()["total"] == 0
            edited = client.patch(
                path, json={"title": "New %_ title"}, headers=owner
            ).json()
            assert (
                edited["description"] == fields["description"]
                and edited["title"] == "New %_ title"
            )
            assert ids[0] in [
                row["id"]
                for row in client.get(
                    "/api/jobs", params={"q": "%_ title", "page_size": 1000}
                ).json()["items"]
            ]
            assert client.get(path).status_code == 200
            assert (
                client.patch(path, json={"status": "Closed"}, headers=owner).status_code
                == 200
            )
            assert client.get(path).status_code == 404
            assert client.get("/api/jobs", params=params).json()["total"] == 1
            owned = client.get("/api/employer/jobs", headers=owner).json()
            assert owned["total"] == 3 and owned["items"][-1]["status"] == "Closed"
            assert (
                client.get(f"/api/employer/jobs/{ids[0]}", headers=owner).status_code
                == 200
            )
        finally:
            with connect() as db:
                db.execute("DELETE FROM jobs WHERE company_name = %s", (company,))
                db.execute("DELETE FROM users WHERE email = ANY(%s)", (emails,))
