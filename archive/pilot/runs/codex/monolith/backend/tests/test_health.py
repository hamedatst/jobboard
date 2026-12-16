from fastapi.testclient import TestClient

from app.main import app


def test_health_with_initialized_database():
    response = TestClient(app).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_with_unreachable_database(monkeypatch, tmp_path):
    # An empty socket directory makes PostgreSQL unreachable for this request.
    monkeypatch.setenv("PGHOST", str(tmp_path))
    response = TestClient(app).get("/api/health")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}


def test_requests_recover_after_database_outage(monkeypatch, tmp_path):
    client = TestClient(app)
    with monkeypatch.context() as outage:
        outage.setenv("PGHOST", str(tmp_path))
        for response in (
            client.get("/api/jobs"),
            client.post("/api/auth/login", json={"email": "person@example.test", "password": "example"}),
            client.get("/api/me/applications", headers={"Authorization": "Bearer example"}),
        ):
            assert response.status_code == 503
            assert response.json() == {"detail": "Database unavailable. Please try again."}
            assert response.headers["cache-control"] == "no-store"

    assert client.get("/api/jobs").status_code == 200
    assert client.get("/api/health").json() == {"status": "ok"}
