"""PostgreSQL integration tests: migrations, constraints, and the live health check."""

from collections.abc import Callable
from datetime import datetime

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.base import Base
from app.db.models import Application, Job, User
from app.domain.enums import (
    ApplicationStatus,
    EmploymentType,
    JobStatus,
    UserRole,
    WorkMode,
)
from app.main import create_app

pytestmark = pytest.mark.integration


def _user(email: str, role: UserRole = UserRole.CANDIDATE) -> User:
    return User(email=email, password_hash="not-a-real-hash", role=role)


def _job(employer_id: int) -> Job:
    return Job(
        employer_id=employer_id,
        title="Backend Engineer",
        company_name="Acme Corp",
        description="Build and maintain the services behind our recruitment platform.",
        location="Ferrara",
        work_mode=WorkMode.HYBRID,
        employment_type=EmploymentType.FULL_TIME,
    )


def _persist[T](session: Session, entity: T) -> T:
    session.add(entity)
    session.flush()
    return entity


def _assert_rejected(session: Session, change: Callable[[], object]) -> None:
    """Assert that the database rejects ``change`` once it is flushed."""

    def apply_and_flush() -> None:
        change()
        session.flush()

    with pytest.raises(IntegrityError):
        apply_and_flush()
    session.rollback()


def test_migrated_schema_matches_models(migrated_engine: Engine) -> None:
    with migrated_engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        differences = compare_metadata(context, Base.metadata)

    assert differences == []


def test_health_reports_ok_with_real_database(
    migrated_engine: Engine, integration_settings: Settings
) -> None:
    with TestClient(create_app(integration_settings)) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_defaults_and_timezone_aware_timestamps(db_session: Session) -> None:
    employer = _persist(db_session, _user("owner@example.com", UserRole.EMPLOYER))
    candidate = _persist(db_session, _user("candidate@example.com"))
    job = _persist(db_session, _job(employer.id))
    application = _persist(
        db_session,
        Application(job_id=job.id, candidate_id=candidate.id, cover_letter="x" * 20),
    )
    db_session.commit()
    db_session.refresh(job)
    db_session.refresh(application)

    assert job.status is JobStatus.PUBLISHED
    assert application.status is ApplicationStatus.SUBMITTED
    assert application.resume_url is None
    timestamps: list[datetime] = [job.created_at, job.updated_at, application.created_at]
    assert all(timestamp.tzinfo is not None for timestamp in timestamps)


def test_email_is_unique_case_insensitively(db_session: Session) -> None:
    _persist(db_session, _user("Person@Example.com"))

    _assert_rejected(db_session, lambda: db_session.add(_user("person@EXAMPLE.COM")))


def test_candidate_cannot_apply_twice_to_the_same_job(db_session: Session) -> None:
    employer = _persist(db_session, _user("owner@example.com", UserRole.EMPLOYER))
    candidate = _persist(db_session, _user("candidate@example.com"))
    job = _persist(db_session, _job(employer.id))

    def apply() -> None:
        db_session.add(Application(job_id=job.id, candidate_id=candidate.id, cover_letter="x" * 20))

    apply()
    db_session.flush()
    _assert_rejected(db_session, apply)


def test_foreign_keys_are_enforced(db_session: Session) -> None:
    _assert_rejected(db_session, lambda: db_session.add(_job(employer_id=999_999)))


@pytest.mark.parametrize(
    "statement",
    [
        "INSERT INTO users (email, password_hash, role) VALUES ('a@b.c', 'h', 'Admin')",
        "UPDATE jobs SET work_mode = 'Anywhere'",
        "UPDATE applications SET status = 'Accepted'",
    ],
)
def test_enumerated_columns_reject_unknown_values(db_session: Session, statement: str) -> None:
    employer = _persist(db_session, _user("owner@example.com", UserRole.EMPLOYER))
    candidate = _persist(db_session, _user("candidate@example.com"))
    job = _persist(db_session, _job(employer.id))
    _persist(
        db_session,
        Application(job_id=job.id, candidate_id=candidate.id, cover_letter="x" * 20),
    )

    _assert_rejected(db_session, lambda: db_session.execute(text(statement)))


def test_data_is_visible_from_a_new_connection_after_commit(
    db_session: Session, migrated_engine: Engine
) -> None:
    _persist(db_session, _user("durable@example.com"))
    db_session.commit()

    with Session(migrated_engine) as other_session:
        emails = other_session.scalars(select(User.email)).all()

    assert emails == ["durable@example.com"]
