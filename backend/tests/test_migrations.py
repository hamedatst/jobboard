"""Static checks of the Alembic migration setup (no database connection)."""

import io
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory

BACKEND_ROOT = Path(__file__).resolve().parents[1]


def alembic_config(output: io.StringIO | None = None) -> Config:
    return Config(str(BACKEND_ROOT / "alembic.ini"), output_buffer=output)


def test_revision_history_has_at_most_one_head() -> None:
    heads = ScriptDirectory.from_config(alembic_config()).get_heads()

    assert len(heads) <= 1, f"Migration history has diverged into several heads: {heads}"


def test_offline_upgrade_generates_postgresql_sql(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_PASSWORD", "secret")
    output = io.StringIO()

    command.upgrade(alembic_config(output), "head", sql=True)

    sql = output.getvalue()
    assert "BEGIN;" in sql
    assert "COMMIT;" in sql
