"""Unit tests for ORM models, database constraints, and Alembic migration parity."""

from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import Engine, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from alembic import command
from app.db.models import (
    Application,
    ApplicationStatus,
    EmploymentType,
    Job,
    JobStatus,
    User,
    UserRole,
    WorkMode,
)
from app.db.session import create_session_factory


def test_case_insensitive_email_uniqueness(sqlite_engine: Engine) -> None:
    session_factory = create_session_factory(sqlite_engine)
    with session_factory() as session:
        session.add(
            User(
                email="Alice@Example.com",
                password_hash="hashed",
                role=UserRole.CANDIDATE,
            )
        )
        session.commit()

    with session_factory() as session:
        session.add(User(email="alice@example.com", password_hash="hashed", role=UserRole.EMPLOYER))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()


def test_unique_application_per_job_and_candidate(sqlite_engine: Engine) -> None:
    session_factory = create_session_factory(sqlite_engine)
    with session_factory() as session:
        employer = User(email="emp@example.com", password_hash="h", role=UserRole.EMPLOYER)
        candidate = User(email="cand@example.com", password_hash="h", role=UserRole.CANDIDATE)
        session.add_all([employer, candidate])
        session.flush()

        job = Job(
            employer_id=employer.id,
            title="Backend Engineer",
            company_name="Acme Corp",
            description="Build reliable FastAPI and PostgreSQL systems for recruitment.",
            location="Remote",
            work_mode=WorkMode.REMOTE,
            employment_type=EmploymentType.FULL_TIME,
            status=JobStatus.PUBLISHED,
        )
        session.add(job)
        session.flush()

        session.add(
            Application(
                job_id=job.id,
                candidate_id=candidate.id,
                cover_letter="I am excited to contribute to your backend engineering team.",
                status=ApplicationStatus.SUBMITTED,
            )
        )
        session.commit()

        session.add(
            Application(
                job_id=job.id,
                candidate_id=candidate.id,
                cover_letter="Duplicate submission attempt for the same position.",
                status=ApplicationStatus.SUBMITTED,
            )
        )
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()


def test_foreign_key_and_check_constraints_enforced(sqlite_engine: Engine) -> None:
    session_factory = create_session_factory(sqlite_engine)
    with session_factory() as session:
        session.add(User(email="badrole@example.com", password_hash="h", role="Admin"))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

    with Session(sqlite_engine) as session:
        session.add(
            Job(
                employer_id=9999,
                title="Orphan Job",
                company_name="Ghost LLC",
                description="A job referencing a nonexistent employer foreign key.",
                location="Berlin",
                work_mode=WorkMode.HYBRID,
                employment_type=EmploymentType.FULL_TIME,
            )
        )
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()


def test_alembic_initial_migration_applies_and_downgrades_cleanly(tmp_path: Path) -> None:
    db_file = tmp_path / "alembic_test.db"
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite+pysqlite:///{db_file}")

    command.upgrade(alembic_cfg, "head")

    from sqlalchemy import text

    from app.db.session import create_db_engine

    engine = create_db_engine(f"sqlite+pysqlite:///{db_file}")
    try:
        inspector = inspect(engine)
        tables = set(inspector.get_table_names())
        assert {"users", "jobs", "applications", "alembic_version"} <= tables

        with engine.connect() as conn:
            index_names = {
                row[0]
                for row in conn.execute(
                    text("SELECT name FROM sqlite_master WHERE type = 'index'")
                )
            }
        assert "uq_users_email_lower" in index_names

        app_uniques = {uc["name"] for uc in inspector.get_unique_constraints("applications")}
        assert "uq_applications_job_candidate" in app_uniques

        with Session(engine) as session:
            session.add(
                User(email="Migrated@Example.com", password_hash="h", role=UserRole.CANDIDATE)
            )
            session.commit()
            session.add(
                User(email="migrated@example.com", password_hash="h", role=UserRole.EMPLOYER)
            )
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()
    finally:
        engine.dispose()

    command.downgrade(alembic_cfg, "base")

    engine_after = create_db_engine(f"sqlite+pysqlite:///{db_file}")
    try:
        inspector_after = inspect(engine_after)
        assert set(inspector_after.get_table_names()) == {"alembic_version"}
    finally:
        engine_after.dispose()
