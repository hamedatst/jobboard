"""Static schema checks that run without a database.

The Alembic migrations are rendered offline (``--sql`` mode) and compared with the DDL that
the ORM models would produce, so model/migration drift is detected in every test run.
"""

import io
from collections.abc import Iterable
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.ddl.postgresql import PostgresqlImpl
from alembic.script import ScriptDirectory
from sqlalchemy import (
    Column,
    ForeignKeyConstraint,
    Index,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql.base import PGDialect
from sqlalchemy.schema import CreateIndex, CreateTable

import app.db.models  # noqa: F401  (registers all tables on Base.metadata)
from app.db.base import Base

BACKEND_DIR = Path(__file__).resolve().parents[1]
OFFLINE_DATABASE_URL = "postgresql://offline:offline@localhost:5432/offline"

SchemaSignature = dict[str, frozenset[str]]


def _alembic_config(output_buffer: io.StringIO | None = None) -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"), output_buffer=output_buffer)
    config.attributes["database_url"] = OFFLINE_DATABASE_URL
    config.attributes["configure_logger"] = False
    return config


def _signature(statements: Iterable[str]) -> SchemaSignature:
    """Map each table/index to its DDL elements, ignoring element order and whitespace."""
    signature: SchemaSignature = {}
    for statement in statements:
        lines = [
            line.strip()
            for line in statement.splitlines()
            if line.strip() and not line.strip().startswith("--")
        ]
        if not lines:
            continue
        header = lines[0]
        if header.startswith("CREATE TABLE "):
            table_name = header.removeprefix("CREATE TABLE ").removesuffix(" (")
            if table_name != "alembic_version":
                signature[f"table {table_name}"] = frozenset(
                    line.rstrip(",").strip() for line in lines[1:-1]
                )
        elif header.startswith(("CREATE INDEX ", "CREATE UNIQUE INDEX ")):
            signature[header] = frozenset({" ".join(lines)})
    return signature


def _migration_signature() -> SchemaSignature:
    buffer = io.StringIO()
    command.upgrade(_alembic_config(buffer), "head", sql=True)
    return _signature(buffer.getvalue().split(";"))


def _model_signature() -> SchemaSignature:
    dialect = PGDialect()  # type: ignore[no-untyped-call]  # unannotated in SQLAlchemy
    statements: list[str] = []
    for table in Base.metadata.sorted_tables:
        statements.append(str(CreateTable(table).compile(dialect=dialect)))
        statements.extend(
            str(CreateIndex(index).compile(dialect=dialect)) for index in table.indexes
        )
    return _signature(statements)


def _table(name: str) -> Table:
    return Base.metadata.tables[name]


def test_migrations_have_a_single_head() -> None:
    heads = ScriptDirectory.from_config(_alembic_config()).get_heads()

    assert len(heads) == 1


def test_migrations_produce_the_schema_declared_by_the_models() -> None:
    migration = _migration_signature()

    assert set(migration) >= {"table users", "table jobs", "table applications"}
    assert migration == _model_signature()


def test_email_uniqueness_is_case_insensitive() -> None:
    unique_indexes = [index for index in _table("users").indexes if index.unique]

    assert [str(index.expressions[0]) for index in unique_indexes] == ["lower((email)::text)"]


def test_email_index_matches_its_postgresql_reflection() -> None:
    """PostgreSQL reflects ``lower(email)`` on a VARCHAR column as ``lower((email)::text)``.

    The model must compare equal to that form, otherwise Alembic autogenerate and the
    integration schema check would report a spurious difference.
    """
    impl = PostgresqlImpl(PGDialect(), None, True, True, None, {})  # type: ignore[no-untyped-call]
    model_index = next(index for index in _table("users").indexes if index.unique)
    reflected_table = Table("users", MetaData(), Column("email", String(254)))
    reflected_index = Index(
        model_index.name, text("lower((email)::text)"), unique=True, _table=reflected_table
    )

    assert impl.compare_indexes(model_index, reflected_index).is_equal


def test_one_application_per_candidate_and_job() -> None:
    unique_columns = [
        tuple(constraint.columns.keys())
        for constraint in _table("applications").constraints
        if isinstance(constraint, UniqueConstraint)
    ]

    assert unique_columns == [("job_id", "candidate_id")]


def test_foreign_keys_reference_the_srs_relations() -> None:
    references = {
        (table_name, element.parent.name, element.target_fullname)
        for table_name in ("jobs", "applications")
        for constraint in _table(table_name).constraints
        if isinstance(constraint, ForeignKeyConstraint)
        for element in constraint.elements
    }

    assert references == {
        ("jobs", "employer_id", "users.id"),
        ("applications", "job_id", "jobs.id"),
        ("applications", "candidate_id", "users.id"),
    }


def test_foreign_key_columns_used_for_lookups_are_indexed() -> None:
    indexed = {
        (index.table.name, column.name)
        for table_name in ("jobs", "applications")
        for index in _table(table_name).indexes
        if isinstance(index, Index) and index.table is not None
        for column in index.columns
    }

    assert {("jobs", "employer_id"), ("applications", "candidate_id")} <= indexed
