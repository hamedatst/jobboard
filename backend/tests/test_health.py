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
