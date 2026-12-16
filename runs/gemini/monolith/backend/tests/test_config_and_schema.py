"""Tests for configuration, ORM data model constraints, and Alembic setup."""

from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect

import app.db.models  # noqa: F401
from app.core.config import Settings
from app.db.base import Base


def test_database_url_normalization_adds_psycopg_driver() -> None:
    settings_pg = Settings(database_url="postgresql://user:pass@db:5432/jobboard")
    assert settings_pg.normalized_database_url == "postgresql+psycopg://user:pass@db:5432/jobboard"

    settings_legacy = Settings(database_url="postgres://user:pass@db:5432/jobboard")
    assert (
        settings_legacy.normalized_database_url
        == "postgresql+psycopg://user:pass@db:5432/jobboard"
    )

    settings_explicit = Settings(database_url="postgresql+psycopg://user:pass@db:5432/jobboard")
    assert (
        settings_explicit.normalized_database_url
        == "postgresql+psycopg://user:pass@db:5432/jobboard"
    )


def test_cors_origin_list_parses_comma_separated_origins() -> None:
    settings = Settings(cors_origins="http://localhost:3000, http://localhost:5173 , ")
    assert settings.cors_origin_list == ["http://localhost:3000", "http://localhost:5173"]


def test_orm_metadata_defines_required_srs_tables_and_constraints() -> None:
    tables = Base.metadata.tables
    assert set(tables.keys()) == {"users", "jobs", "applications"}

    users_table = tables["users"]
    assert {"id", "email", "password_hash", "role", "created_at"} <= set(users_table.columns.keys())
    user_index_names = {idx.name for idx in users_table.indexes}
    assert "ix_users_email_lower_unique" in user_index_names

    jobs_table = tables["jobs"]
    assert {
        "id",
        "employer_id",
        "title",
        "company_name",
        "description",
        "location",
        "work_mode",
        "employment_type",
        "status",
        "created_at",
        "updated_at",
    } <= set(jobs_table.columns.keys())
    job_fk_targets = {fk.target_fullname for fk in jobs_table.foreign_keys}
    assert "users.id" in job_fk_targets

    applications_table = tables["applications"]
    assert {
        "id",
        "job_id",
        "candidate_id",
        "cover_letter",
        "resume_url",
        "status",
        "created_at",
        "updated_at",
    } <= set(applications_table.columns.keys())
    app_fk_targets = {fk.target_fullname for fk in applications_table.foreign_keys}
    assert {"jobs.id", "users.id"} <= app_fk_targets

    unique_constraints = [
        tuple(c.name for c in uc.columns)
        for uc in applications_table.constraints
        if getattr(uc, "name", None) == "uq_applications_job_id_candidate_id"
    ]
    assert unique_constraints == [("job_id", "candidate_id")]


def test_orm_tables_can_be_created_in_sqlite_memory() -> None:
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    assert set(inspector.get_table_names()) == {"users", "jobs", "applications"}
    engine.dispose()


def test_alembic_script_directory_has_single_valid_head() -> None:
    backend_root = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_root / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_root / "alembic"))
    script = ScriptDirectory.from_config(alembic_cfg)

    heads = script.get_heads()
    assert heads == ["0001_initial_schema"]
