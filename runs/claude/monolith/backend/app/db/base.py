"""Declarative base and shared column types for ORM models."""

from enum import StrEnum

from sqlalchemy import Enum, MetaData
from sqlalchemy.orm import DeclarativeBase

# Deterministic constraint names keep Alembic migrations stable and reviewable.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

ENUM_VALUE_MAX_LENGTH = 20


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def string_enum(enum_class: type[StrEnum], name: str) -> Enum:
    """Store a ``StrEnum`` as VARCHAR guarded by a CHECK constraint on its values.

    A non-native enum avoids PostgreSQL ``CREATE TYPE`` management in migrations while the
    CHECK constraint still rejects values outside the SRS vocabulary.
    """
    return Enum(
        enum_class,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=ENUM_VALUE_MAX_LENGTH,
        validate_strings=True,
        values_callable=lambda members: [member.value for member in members],
    )
