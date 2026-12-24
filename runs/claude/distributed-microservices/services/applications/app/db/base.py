"""Declarative base, naming conventions and portable column types."""

from collections.abc import Iterable

from sqlalchemy import JSON, BigInteger, Integer, MetaData
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase

NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

# BIGSERIAL on PostgreSQL; INTEGER on SQLite so that test databases auto-increment.
BigIntPrimaryKey = BigInteger().with_variant(Integer(), "sqlite")
# JSONB on PostgreSQL; generic JSON elsewhere (tests).
JsonDocument = JSON().with_variant(JSONB(), "postgresql")


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def allowed_values_check(column: str, values: Iterable[str]) -> str:
    """Build a SQL ``IN`` expression restricting a text column to fixed values."""
    literals = ", ".join("'" + value.replace("'", "''") + "'" for value in values)
    return f"{column} IN ({literals})"
