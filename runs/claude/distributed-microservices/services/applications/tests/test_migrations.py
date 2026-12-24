"""Static migration checks: render the PostgreSQL DDL offline (no database required)."""

import io
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory

from app.db import models  # noqa: F401
from app.db.base import Base

SERVICE_ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def offline_sql(monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setenv(
        "DATABASE_URL", "postgresql+asyncpg://migrator:secret@localhost/applications"
    )
    buffer = io.StringIO()
    config = Config(str(SERVICE_ROOT / "alembic.ini"), output_buffer=buffer)
    command.upgrade(config, "head", sql=True)
    return buffer.getvalue()


def test_migrations_have_a_single_head() -> None:
    script = ScriptDirectory.from_config(Config(str(SERVICE_ROOT / "alembic.ini")))
    assert len(script.get_heads()) == 1


def test_migrations_create_every_model_table(offline_sql: str) -> None:
    for table_name in Base.metadata.tables:
        assert f"CREATE TABLE {table_name} (" in offline_sql


def test_migrations_enforce_application_constraints(offline_sql: str) -> None:
    assert (
        "CONSTRAINT uq_applications_job_id_candidate_id UNIQUE (job_id, candidate_id)"
        in offline_sql
    )
    assert "FOREIGN KEY(job_id) REFERENCES job_snapshots (job_id)" in offline_sql
    assert "status VARCHAR(20) DEFAULT 'Submitted' NOT NULL" in offline_sql
    assert "CHECK (status IN ('Submitted', 'Reviewed', 'Rejected'))" in offline_sql
    assert "CONSTRAINT pk_processed_events PRIMARY KEY (event_id)" in offline_sql
