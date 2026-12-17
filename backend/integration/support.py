"""Public API fixtures for tests run against a disposable deployment."""

from uuid import uuid4


def credentials():
    return {"email": f"eval-{uuid4().hex}@example.test", "password": uuid4().hex}


def login(client, details):
    response = client.post("/api/auth/login", json=details)
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def register(client, role, details=None):
    if details is None:
        details = credentials()
    response = client.post("/api/auth/register", json={**details, "role": role})
    assert response.status_code == 201
    return response.json(), login(client, details)


def job_fields():
    return {
        "title": "Systems designer",
        "company_name": f"Studio {uuid4().hex}",
        "description": "Design and implement accessible applications.",
        "location": "Ferrara",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
    }
