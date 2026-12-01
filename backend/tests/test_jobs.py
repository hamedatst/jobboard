from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from fastapi.testclient import TestClient
import psycopg
import pytest

from app.main import app

client = TestClient(app)
fields = {
    "title": "Project engineer", "company_name": "Pilot Works", "location": "Ferrara",
    "description": "Work with colleagues to deliver recruitment projects.",
    "work_mode": "Hybrid", "employment_type": "Full-time",
}


@pytest.fixture(scope="module")
def actors():
    accounts = {}
    try:
        for name, role in (("owner", "Employer"), ("peer", "Employer"), ("candidate", "Candidate")):
            login = {"email": f"jobs-{uuid4().hex}@example.test", "password": "jobboard-test"}
            registered = client.post("/api/auth/register", json={**login, "role": role})
            assert registered.status_code == 201
            token = client.post("/api/auth/login", json=login).json()["access_token"]
            accounts[name] = (registered.json()["id"], {"Authorization": f"Bearer {token}"})
        yield accounts
    finally:
        with psycopg.connect() as conn:
            ids = [user_id for user_id, _ in accounts.values()]
            conn.execute("DELETE FROM applications WHERE job_id IN (SELECT id FROM jobs WHERE employer_id = ANY(%s))", (ids,))
            conn.execute("DELETE FROM jobs WHERE employer_id = ANY(%s)", (ids,))
            conn.execute("DELETE FROM users WHERE id = ANY(%s)", (ids,))


def publish(headers, **changes):
    response = client.post("/api/jobs", json={**fields, **changes}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def test_job_lifecycle_and_ownership(actors):
    owner_id, owner = actors["owner"]
    _, peer = actors["peer"]
    candidate_id, candidate = actors["candidate"]
    job = publish(owner)
    path = f"/api/jobs/{job['id']}"
    assert job["employer_id"] == owner_id and job["status"] == "Published"
    assert client.get(path).json() == job
    for headers, code in (({}, 401), ({"Authorization": "Bearer expired-or-unknown"}, 401), (candidate, 403)):
        assert client.get("/api/employer/jobs", headers=headers).status_code == code
        assert client.post("/api/jobs", json=fields, headers=headers).status_code == code
        assert client.patch(path, json={"status": "Closed"}, headers=headers).status_code == code
    for change in ({"title": "Other title"}, {"status": "Closed"}):
        assert client.patch(path, json=change, headers=peer).status_code == 403
    assert client.get(path).json() == job
    assert job["id"] not in [item["id"] for item in client.get("/api/employer/jobs", headers=peer).json()["items"]]
    with ThreadPoolExecutor(max_workers=2) as pool:
        updates = list(pool.map(lambda change: client.patch(path, json=change, headers=owner),
                                [{"title": "Updated engineer"}, {"location": "Bologna"}]))
    assert all(r.status_code == 200 for r in updates)
    edited = client.get(path, headers=candidate).json()
    assert edited["title"] == "Updated engineer" and edited["location"] == "Bologna"
    assert edited["created_at"] == job["created_at"] and edited["updated_at"] > job["updated_at"]
    with psycopg.connect() as conn:
        conn.execute("INSERT INTO applications (job_id, candidate_id, cover_letter) VALUES (%s, %s, %s)",
                     (job["id"], candidate_id, "Keep this application after closing."))
    closed = client.patch(path, json={"status": "Closed"}, headers=owner)
    assert closed.status_code == 200 and closed.json()["status"] == "Closed"
    for headers in ({}, candidate, peer):
        assert client.get(path, headers=headers).status_code == 404
    assert client.get(path, headers=owner).json() == closed.json()
    assert closed.json() in client.get("/api/employer/jobs", headers=owner).json()["items"]
    assert client.delete(path, headers=owner).status_code == 405
    with psycopg.connect() as conn:
        assert conn.execute("SELECT status FROM applications WHERE job_id=%s", (job["id"],)).fetchone() == ("Submitted",)
    assert client.get("/api/jobs/9223372036854775807").status_code == 404
    assert client.patch("/api/jobs/9223372036854775807", headers=owner, json={"status": "Closed"}).status_code == 404


def test_job_validation(actors):
    _, owner = actors["owner"]
    job = publish(owner, title="ABC", company_name="Co", location="NY", description="x" * 30)
    path = f"/api/jobs/{job['id']}"
    for key in fields:
        response = client.post("/api/jobs", headers=owner, json={k: v for k, v in fields.items() if k != key})
        assert response.status_code == 422, key
    invalid = [
        {"title": "ab"}, {"title": " " * 3}, {"title": "x" * 121}, {"title": "bad\0title"},
        {"company_name": "x"}, {"company_name": "x" * 101}, {"location": "A"}, {"location": "x" * 101},
        {"description": "x" * 29}, {"description": "x" * 5001}, {"work_mode": "Unknown"},
        {"employment_type": "Contract"}, {"status": "Draft"}, {"title": None}, {"employer_id": actors["peer"][0]},
    ]
    for change in invalid:
        assert client.post("/api/jobs", headers=owner, json={**fields, **change}).status_code == 422, change.keys()
        assert client.patch(path, headers=owner, json=change).status_code == 422, change.keys()
    assert client.patch(path, headers=owner, json={}).status_code == 422
    assert client.get(path).json() == job
    for mode, employment in (("Remote", "Part-time"), ("On-site", "Internship")):
        updated = client.patch(path, headers=owner, json={
            "title": "x" * 120, "company_name": "x" * 100, "location": "x" * 100,
            "description": "x" * 5000, "work_mode": mode, "employment_type": employment,
        })
        assert updated.status_code == 200 and updated.json()["employment_type"] == employment


def test_search_filters_and_pagination(actors):
    _, owner = actors["owner"]
    _, peer = actors["peer"]
    key = uuid4().hex
    postings = [publish(owner, title=f"{key} job {i}") for i in range(10)]
    company_match = publish(peer, company_name=f"Company {key}", work_mode="Remote", employment_type="Internship")
    postings.append(company_match)
    publish(peer, title=f"{key} closed", status="Closed")
    publish(peer, description=f"Only the description contains {key}.")
    ids = [job["id"] for job in postings]
    with psycopg.connect() as conn:
        # Ties need a deterministic second key. The oldest ID has the newest date.
        conn.execute("UPDATE jobs SET created_at='2025-01-01' WHERE id = ANY(%s)", (ids,))
        conn.execute("UPDATE jobs SET created_at='2025-01-02' WHERE id = %s", (ids[0],))

    def search(**filters):
        response = client.get("/api/jobs", params={"q": key.upper(), **filters})
        assert response.status_code == 200, response.text
        return response.json()

    first = search()
    assert (first["page"], first["page_size"], first["total"], first["total_pages"]) == (1, 10, 11, 2)
    assert [j["id"] for j in first["items"] + search(page=2)["items"]] == [ids[0], *reversed(ids[1:])]
    assert [j["id"] for j in search(sort="oldest", page_size=20)["items"]] == ids[1:] + ids[:1]
    assert search(page=3)["items"] == [] and search(page=3)["total"] == 11
    for name, value in (("location", "MILAN"), ("employment_type", "Part-time"), ("work_mode", "On-site")):
        assert search(**{name: value})["total"] == 0
    assert [j["id"] for j in search(location="RRA", work_mode="remote", employment_type="internship")["items"]] == [company_match["id"]]
    assert search(work_mode="", employment_type="")["total"] == 11
    literal = publish(owner, title=f"{key}%_ literal")
    assert [j["id"] for j in search(q=f"{key}%_")["items"]] == [literal["id"]]
    for params in ({"page": 0}, {"page_size": 0}, {"page_size": 101}, {"work_mode": "bad"}, {"sort": "bad"}):
        assert client.get("/api/jobs", params=params).status_code == 422
    owner_page = client.get("/api/employer/jobs", params={"page_size": 2}, headers=peer).json()
    assert len(owner_page["items"]) == 2 and owner_page["total"] >= 3
    assert all(j["employer_id"] == actors["peer"][0] for j in owner_page["items"])
