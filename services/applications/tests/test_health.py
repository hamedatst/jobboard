from datetime import UTC, datetime
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from app.core.config import ApplicationsSettings
from app.db.base import Base
from app.db.models import JobProjection
from app.events.consumer import JobEventProjector
from app.events.contracts import EVENT_JOB_CLOSED, EVENT_JOB_CREATED, IncomingEvent
from app.main import create_app


def _test_settings() -> ApplicationsSettings:
    return ApplicationsSettings(
        database_url="sqlite+pysqlite:///:memory:",
        broker_url="amqp://guest:guest@broker:5672/%2F",
        jwt_secret="test-only-jwt-secret-value-at-least-32-chars",
        enable_event_consumer=False,
        projection_wait_attempts=0,
    )


def test_health_returns_200_when_database_is_available() -> None:
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)

    app = create_app(settings=_test_settings(), engine=engine)
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "service": "applications",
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
            "service": "applications",
            "status": "degraded",
            "database": "unavailable",
        }

        should_fail = False
        recovered = client.get("/health")
        assert recovered.status_code == 200
        assert recovered.json()["database"] == "ok"

    engine.dispose()


def test_job_event_projector_is_idempotent_on_duplicate_deliveries() -> None:
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    projector = JobEventProjector(session_factory)

    job_id = uuid4()
    employer_id = uuid4()
    created_event_id = uuid4()
    created_event = IncomingEvent(
        event_id=created_event_id,
        event_type=EVENT_JOB_CREATED,
        event_version=1,
        occurred_at=datetime.now(UTC),
        producer="jobs",
        payload={
            "job_id": str(job_id),
            "employer_id": str(employer_id),
            "title": "Platform Engineer",
            "company_name": "Acme",
            "status": "Published",
        },
    )

    assert projector.apply(created_event) is True
    assert projector.apply(created_event) is False

    closed_event = IncomingEvent(
        event_id=uuid4(),
        event_type=EVENT_JOB_CLOSED,
        event_version=1,
        occurred_at=datetime.now(UTC),
        producer="jobs",
        payload={
            "job_id": str(job_id),
            "employer_id": str(employer_id),
            "title": "Platform Engineer",
            "company_name": "Acme",
            "status": "Closed",
        },
    )
    assert projector.apply(closed_event) is True

    with session_factory() as session:
        projection = session.get(JobProjection, job_id)
        assert projection is not None
        assert projection.status == "Closed"
        assert projection.title == "Platform Engineer"

    engine.dispose()
