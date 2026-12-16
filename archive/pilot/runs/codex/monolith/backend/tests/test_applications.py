from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from time import monotonic, sleep

from fastapi.testclient import TestClient
import psycopg
import pytest

from app.main import app

client = TestClient(app)
mine = "/api/me/applications"
letter = "I have experience coordinating local engineering projects."


@pytest.fixture
def make_job(actors):
    created = []

    def create(title="Project engineer", employer="owner"):
        response = client.post("/api/jobs", headers=actors[employer][1], json={
            "title": title, "company_name": "Pilot Works", "description": letter, "location": "Ferrara",
            "work_mode": "Remote", "employment_type": "Full-time",
        })
        assert response.status_code == 201
        job = response.json()
        created.append(job["id"])
        return job

    yield create
    with psycopg.connect() as conn:
        conn.execute("DELETE FROM applications WHERE job_id = ANY(%s)", (created,))
        conn.execute("DELETE FROM jobs WHERE id = ANY(%s)", (created,))


@pytest.fixture
def path(make_job):
    return f"/api/jobs/{make_job()['id']}/applications"


def test_submission_tracking_and_review_after_closure(actors, make_job):
    owner, candidate, second = (actors[name][1] for name in ("owner", "candidate", "second"))
    job = make_job()
    path = f"/api/jobs/{job['id']}/applications"
    resume = "https://example.test/candidate/resume.pdf"
    sent = client.post(path, headers=candidate, json={"cover_letter": letter, "resume_url": resume})
    assert sent.status_code == 201
    record = sent.json()
    assert (record["candidate_id"], record["job_id"], record["status"]) == (actors["candidate"][0], job["id"], "Submitted")
    assert datetime.fromisoformat(record["created_at"]).tzinfo is not None
    assert client.get(mine, headers=second).json()["items"] == []
    assert client.patch(f"/api/jobs/{job['id']}", headers=owner, json={"status": "Closed"}).status_code == 200
    closed = client.post(path, headers=second, json={"cover_letter": letter})
    assert closed.status_code == 409 and "closed" in closed.json()["detail"].lower()
    assert client.get(mine, headers=second).json()["total"] == 0

    listing = client.get(path, headers=owner)
    assert listing.headers["Cache-Control"] == "private, no-store"
    (applicant,) = listing.json()["items"]
    assert listing.json()["job_title"] == job["title"]
    assert applicant["candidate_email"] == client.get("/api/auth/me", headers=candidate).json()["email"]
    assert (applicant["id"], applicant["cover_letter"], applicant["resume_url"]) == (record["id"], letter, resume)
    for status in ("Reviewed", "Rejected", "Submitted"):
        updated = client.patch(f"/api/applications/{record['id']}/status", headers=owner, json={"status": status})
        assert updated.status_code == 200 and updated.json()["status"] == status
        response = client.get(mine, headers=candidate)
        assert response.headers["Cache-Control"] == "private, no-store"
        (tracked,) = response.json()["items"]
        assert (tracked["id"], tracked["job_title"], tracked["job_status"]) == (record["id"], job["title"], "Closed")
        assert (tracked["created_at"], tracked["status"]) == (record["created_at"], status)
        assert tracked["updated_at"] > record["created_at"]


def test_application_permissions_and_ownership(actors, path):
    owner, candidate, peer, second = (actors[name][1] for name in ("owner", "candidate", "peer", "second"))
    payload = {"cover_letter": letter}
    assert client.get(path, headers=peer).status_code == 403  # Even an empty applicant list is private.
    record = client.post(path, headers=candidate, json=payload).json()
    review = f"/api/applications/{record['id']}/status"
    for headers in ({}, {"Authorization": "Bearer invalid"}):
        assert client.get(path, headers=headers).status_code == 401
        assert client.get(mine, headers=headers).status_code == 401
        assert client.post(path, headers=headers, json=payload).status_code == 401
        assert client.patch(review, headers=headers, json={"status": "Reviewed"}).status_code == 401
    for headers in (owner, peer):
        assert client.post(path, headers=headers, json=payload).status_code == 403
        assert client.get(mine, headers=headers).status_code == 403
    for headers in (candidate, second, peer):
        assert client.get(path, headers=headers).status_code == 403
        assert client.patch(review, headers=headers, json={"status": "Rejected"}).status_code == 403
    assert client.get(mine, headers=second, params={"candidate_id": record["candidate_id"]}).status_code == 422
    assert client.get(mine, headers=second).json()["items"] == []
    assert client.get(mine, headers=candidate).json()["items"][0]["status"] == "Submitted"
    missing = 2**63 - 1
    assert client.get(f"/api/jobs/{missing}/applications", headers=owner).status_code == 404
    assert client.post(f"/api/jobs/{missing}/applications", headers=candidate, json=payload).status_code == 404
    assert client.patch(f"/api/applications/{missing}/status", headers=owner, json={"status": "Reviewed"}).status_code == 404


@pytest.mark.parametrize("invalid", [
    {}, {"cover_letter": "a" * 19}, {"cover_letter": "a" * 1001}, {"cover_letter": " " * 20},
    {"cover_letter": "abc\0" * 10}, {"cover_letter": None},
    {"cover_letter": letter, "resume_url": "relative/path"}, {"cover_letter": letter, "resume_url": "https://"},
    {"cover_letter": letter, "resume_url": "ftp://example.test/file"}, {"cover_letter": letter, "candidate_id": 1},
    {"cover_letter": letter, "status": "Reviewed"},
])
def test_invalid_submission(actors, path, invalid):
    response = client.post(path, headers=actors["candidate"][1], json=invalid)
    assert response.status_code == 422
    assert client.get(path, headers=actors["owner"][1]).json()["total"] == 0


def test_bounds_pagination_and_status_validation(actors, make_job):
    owner, candidate, second = (actors[name][1] for name in ("owner", "candidate", "second"))
    first = make_job()
    path = f"/api/jobs/{first['id']}/applications"
    app1 = client.post(path, headers=candidate, json={"cover_letter": "x" * 20})
    app2 = client.post(path, headers=second, json={"cover_letter": "x" * 1000, "resume_url": ""})
    assert app1.status_code == app2.status_code == 201
    assert app1.json()["resume_url"] is None and app2.json()["resume_url"] is None
    another_job = make_job("Elsewhere", "peer")
    extra = client.post(f"/api/jobs/{another_job['id']}/applications", headers=candidate, json={"cover_letter": letter})
    assert extra.status_code == 201
    for endpoint, headers, ids in ((path, owner, [app1.json()["id"], app2.json()["id"]]),
                                  (mine, candidate, [app1.json()["id"], extra.json()["id"]])):
        for page in (1, 2, 3):
            result = client.get(endpoint, headers=headers, params={"page_size": 1, "page": page, "sort": "oldest"}).json()
            assert (result["page"], result["page_size"], result["total"], result["total_pages"]) == (page, 1, 2, 2)
            assert [r["id"] for r in result["items"]] == ids[page-1:page]
        assert [r["id"] for r in client.get(endpoint, headers=headers).json()["items"]] == list(reversed(ids))
        assert client.get(endpoint, headers=headers, params={"page": 0}).status_code == 422
    for invalid in ({}, {"status": "Accepted"}, {"status": None}, {"status": "Rejected", "job_id": another_job["id"]}):
        assert client.patch(f"/api/applications/{app1.json()['id']}/status", headers=owner, json=invalid).status_code == 422
    saved = {item["id"]: item["status"] for item in client.get(path, headers=owner).json()["items"]}
    assert saved[app1.json()["id"]] == "Submitted"


def test_simultaneous_duplicate_submissions(actors, path):
    candidate = actors["candidate"][1]
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda text: client.post(path, headers=candidate, json={"cover_letter": text}),
                                  [letter, "This is a distinct concurrent submission."]))
    assert sorted(r.status_code for r in responses) == [201, 409]
    winner = next(r.json() for r in responses if r.status_code == 201)
    result = client.get(path, headers=actors["owner"][1]).json()
    assert result["total"] == 1
    assert result["items"][0]["cover_letter"] == winner["cover_letter"]


@pytest.mark.parametrize("commit_closure", [True, False])
def test_submission_waits_for_in_progress_closure(actors, make_job, commit_closure):
    job = make_job()
    path = f"/api/jobs/{job['id']}/applications"
    with ThreadPoolExecutor(max_workers=1) as pool:
        with psycopg.connect() as closing:
            closing.execute("UPDATE jobs SET status='Closed' WHERE id=%s", (job["id"],))
            submission = pool.submit(client.post, path, headers=actors["candidate"][1], json={"cover_letter": letter})
            deadline = monotonic() + 5
            while not closing.execute(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid)))"
            ).fetchone()[0]:
                assert monotonic() < deadline and not submission.done(), "Submission did not wait for the job update"
                closing.execute("SELECT pg_stat_clear_snapshot()")
                sleep(0.02)
            if not commit_closure:
                closing.rollback()
        assert submission.result(timeout=5).status_code == (409 if commit_closure else 201)
    assert client.get(path, headers=actors["owner"][1]).json()["total"] == (0 if commit_closure else 1)
