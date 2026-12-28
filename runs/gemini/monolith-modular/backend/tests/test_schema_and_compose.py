"""Tests for Alembic migrations, database schema constraints, and Compose config."""

from pathlib import Path

import yaml
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent


def test_alembic_upgrade_and_downgrade_schema(tmp_path: Path) -> None:
    db_file = tmp_path / "migration_test.db"
    db_url = f"sqlite+pysqlite:///{db_file}"

    alembic_cfg = Config(str(BACKEND_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "head")

    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        tables = set(inspector.get_table_names())
        assert {"users", "jobs", "applications"}.issubset(tables)

        user_cols = {col["name"] for col in inspector.get_columns("users")}
        assert user_cols == {"id", "email", "password_hash", "role", "created_at"}

        job_cols = {col["name"] for col in inspector.get_columns("jobs")}
        assert job_cols == {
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
        }
        job_fks = inspector.get_foreign_keys("jobs")
        assert any(
            fk["referred_table"] == "users" and fk["constrained_columns"] == ["employer_id"]
            for fk in job_fks
        )

        app_cols = {col["name"] for col in inspector.get_columns("applications")}
        assert app_cols == {
            "id",
            "job_id",
            "candidate_id",
            "cover_letter",
            "resume_url",
            "status",
            "created_at",
            "updated_at",
        }
        app_fks = inspector.get_foreign_keys("applications")
        assert any(
            fk["referred_table"] == "jobs" and fk["constrained_columns"] == ["job_id"]
            for fk in app_fks
        )
        assert any(
            fk["referred_table"] == "users" and fk["constrained_columns"] == ["candidate_id"]
            for fk in app_fks
        )
        unique_constraints = inspector.get_unique_constraints("applications")
        assert any(
            set(uc["column_names"]) == {"job_id", "candidate_id"} for uc in unique_constraints
        )
    finally:
        engine.dispose()

    # Verify clean downgrade and repeatable re-upgrade
    command.downgrade(alembic_cfg, "base")
    command.upgrade(alembic_cfg, "head")


def test_docker_compose_defines_required_services_and_persistent_volume() -> None:
    compose_path = REPO_ROOT / "docker-compose.yml"
    assert compose_path.is_file()

    compose = yaml.safe_load(compose_path.read_text(encoding="utf-8"))
    services = compose["services"]

    # Required service names from docs/architecture-modular-monolith.md
    for required_service in ("db", "backend", "frontend"):
        assert required_service in services, f"Missing Compose service: {required_service}"

    assert "migrate" in services
    assert "postgres_data" in compose.get("volumes", {})

    db_volumes = services["db"].get("volumes", [])
    assert any(
        vol.startswith("postgres_data:/var/lib/postgresql/data") for vol in db_volumes
    ), "PostgreSQL service must mount persistent volume at /var/lib/postgresql/data"

    assert "healthcheck" in services["db"]
    assert "healthcheck" in services["backend"]


def test_env_example_documents_required_variables() -> None:
    env_example = (REPO_ROOT / ".env.example").read_text(encoding="utf-8")
    for var in (
        "POSTGRES_USER=",
        "POSTGRES_PASSWORD=",
        "POSTGRES_DB=",
        "JWT_SECRET_KEY=",
        "ACCESS_TOKEN_EXPIRE_MINUTES=",
        "BACKEND_PORT=",
        "FRONTEND_PORT=",
        "VITE_API_BASE_URL=",
    ):
        assert var in env_example, f"Missing {var} in .env.example"
