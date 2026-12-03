from uuid import uuid4

from fastapi.testclient import TestClient
import psycopg
import pytest

from app.main import app

client = TestClient(app)


@pytest.fixture(scope="module")
def actors():
    accounts = {}
    try:
        for name, role in (
            ("owner", "Employer"), ("peer", "Employer"), ("candidate", "Candidate"), ("second", "Candidate"),
        ):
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
