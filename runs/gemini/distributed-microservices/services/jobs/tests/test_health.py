from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError

from app.core.config import JobsSettings
from app.db.base import Base
from app.events.contracts import (
    EVENT_JOB_CLOSED,
    EVENT_JOB_CREATED,
    EVENT_JOB_UPDATED,
    EventEnvelope,
)
from app.main import create_app


def _test_settings() -> JobsSettings:
    return JobsSettings(
        database_url="sqlite+pysqlite:///:memory:",
        broker_url="amqp://guest:guest@broker:5672/%2F",
        jwt_secret="test-only-jwt-secret-value-at-least-32-chars",
        enable_outbox_relay=False,
    )


def test_health_returns_200_when_database_is_available() -> None:
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)

    app = create_app(settings=_test_settings(), engine=engine)
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "service": "jobs",
        "status": "ok",
        "database": "ok",
    }
    engine.dispose()


def test_health_returns_503_when_database_fails_and_recovers(monkeypatch) -> None:
    engine = create_engine("sqlite+pysqlite:///:memory:")
    app = create_app(settings=_test_settings(), engine=engine)

    original_connect = engine.connect
    should_fail = True

    def flaky_connect(*args, **kwargs):
        if should_fail:
            raise OperationalError("SELECT 1", {}, Exception("connection refused"))
        return original_connect(*args, **kwargs)

    monkeypatch.setattr(engine, "connect", flaky_connect)

    with TestClient(app) as client:
        degraded = client.get("/health")
        assert degraded.status_code == 503
        assert degraded.json() == {
            "service": "jobs",
            "status": "degraded",
            "database": "unavailable",
        }

        should_fail = False
        recovered = client.get("/health")
        assert recovered.status_code == 200
        assert recovered.json()["database"] == "ok"

    engine.dispose()


def test_job_lifecycle_event_envelopes() -> None:
    for event_type in (EVENT_JOB_CREATED, EVENT_JOB_UPDATED, EVENT_JOB_CLOSED):
        envelope = EventEnvelope.create(
            event_type=event_type,
            payload={
                "job_id": "job-1",
                "employer_id": "emp-1",
                "title": "Backend Engineer",
                "company_name": "Acme Corp",
                "status": "Closed" if event_type == EVENT_JOB_CLOSED else "Published",
            },
        )
        serialized = envelope.to_dict()
        assert serialized["event_type"] == event_type
        assert serialized["producer"] == "jobs"
        assert serialized["payload"]["job_id"] == "job-1"
