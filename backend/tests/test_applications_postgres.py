"""Opt-in application lifecycle on the external runner's disposable PostgreSQL."""

import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from psycopg.errors import ForeignKeyViolation, LockNotAvailable

from applications.initialize import initialize as initialize_applications
from identity.initialize import initialize as initialize_identity
from jobs.initialize import initialize as initialize_jobs
from jobs.public import require_open_for_submission
from main import app
from shared.database import connect


@pytest.mark.skipif(
    os.getenv("JOBBOARD_TEST_POSTGRES") != "1", reason="Deferred to external evaluation"
)
def test_applications_are_unique_private_and_retained():
    initialize_identity()
    initialize_jobs()
    initialize_applications()
    initialize_applications()
    emails = []
    job_id = None
    cover = "I have experience in research and service design."
    with TestClient(app) as client:

        def account(role):
            email = f"application-{uuid4().hex}@example.test"
            emails.append(email)
            credentials = {"email": email, "password": "application test password"}
            user = client.post("/api/auth/register", json=credentials | {"role": role})
            assert user.status_code == 201
            token = client.post("/api/auth/login", json=credentials).json()[
                "access_token"
            ]
            return user.json(), {"Authorization": f"Bearer {token}"}

        try:
            _, owner = account("Employer")
            _, outsider = account("Employer")
            user, candidate = account("Candidate")
            _, second_candidate = account("Candidate")
            job = client.post(
                "/api/jobs",
                headers=owner,
                json={
                    "title": "Design lead",
                    "company_name": "Studio",
                    "description": cover,
                    "work_mode": "Hybrid",
                    "employment_type": "Full-time",
                    "location": "Ferrara",
                },
            )
            assert job.status_code == 201
            job_id = job.json()["id"]
            path = f"/api/jobs/{job_id}/applications"
            body = {
                "cover_letter": cover,
                "resume_url": "https://cv.example/design.pdf",
            }

            # Job closure needs this same UPDATE-strength row lock.
            with connect() as transaction:
                require_open_for_submission(job_id, transaction)
                with pytest.raises(LockNotAvailable), connect() as concurrent:
                    concurrent.execute(
                        "SELECT id FROM jobs WHERE id = %s FOR NO KEY UPDATE NOWAIT",
                        (job_id,),
                    )

            def submit():
                return client.post(path, headers=candidate, json=body)

            with ThreadPoolExecutor(max_workers=2) as pool:
                futures = [pool.submit(submit) for _ in range(2)]
                attempts = [future.result() for future in futures]
            assert sorted(result.status_code for result in attempts) == [201, 409]
            entry = next(
                result.json() for result in attempts if result.status_code == 201
            )
            assert (
                entry["status"] == "Submitted" and entry["candidate_id"] == user["id"]
            )
            review = f"/api/applications/{entry['id']}/status"
            assert client.get(path, headers=outsider).status_code == 403
            assert (
                client.patch(
                    review, headers=outsider, json={"status": "Rejected"}
                ).status_code
                == 403
            )
            assert (
                client.patch(
                    review, headers=candidate, json={"status": "Reviewed"}
                ).status_code
                == 403
            )
            assert (
                client.get(
                    "/api/me/applications",
                    headers=second_candidate,
                    params={"candidate_id": user["id"]},
                ).json()["total"]
                == 0
            )

            assert (
                client.patch(
                    f"/api/jobs/{job_id}", headers=owner, json={"status": "Closed"}
                ).status_code
                == 200
            )
            assert (
                client.post(
                    path, headers=second_candidate, json={"cover_letter": cover}
                ).status_code
                == 409
            )
            page = client.get(path, headers=owner).json()
            assert page["total"] == 1 and page["items"] == [
                entry | {"candidate_email": user["email"]}
            ]
            assert (
                client.get(path, headers=owner, params={"page": 2}).json()["items"]
                == []
            )
            result = client.patch(review, headers=owner, json={"status": "Reviewed"})
            assert result.status_code == 200 and result.json()["status"] == "Reviewed"
            tracked = client.get("/api/me/applications", headers=candidate).json()
            assert tracked["total"] == 1 and tracked["items"] == [
                result.json() | {"job_title": "Design lead"}
            ]

            for ids in [(-1, user["id"]), (job_id, -1)]:
                with pytest.raises(ForeignKeyViolation), connect() as db:
                    db.execute(
                        "INSERT INTO applications (job_id, candidate_id, cover_letter) VALUES (%s,%s,%s)",
                        (*ids, cover),
                    )
        finally:
            with connect() as db:
                db.execute("DELETE FROM applications WHERE job_id = %s", (job_id,))
                db.execute("DELETE FROM jobs WHERE id = %s", (job_id,))
                db.execute("DELETE FROM users WHERE email = ANY(%s)", (emails,))
