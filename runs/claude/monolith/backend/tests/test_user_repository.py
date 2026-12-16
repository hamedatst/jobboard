"""Database-free tests of the user repository's SQL and error translation.

Behaviour against a real PostgreSQL server is covered by ``tests/integration/test_auth.py``.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from types import SimpleNamespace
from typing import cast

import pytest
from sqlalchemy.dialects.postgresql.base import PGDialect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.sql import Select

from app.db.models import User
from app.db.models.user import EMAIL_LOWER_UNIQUE_INDEX
from app.domain.enums import UserRole
from app.domain.errors import EmailAlreadyRegisteredError
from app.repositories.user_repository import UserRepository


class _NoRows:
    def one_or_none(self) -> None:
        return None


class FakeSession:
    """Records statements and can simulate a unique violation when inserting."""

    def __init__(self, violated_constraint: str | None = None) -> None:
        self.statements: list[Select[tuple[User]]] = []
        self.added: list[object] = []
        self._violated_constraint = violated_constraint

    def scalars(self, statement: Select[tuple[User]]) -> _NoRows:
        self.statements.append(statement)
        return _NoRows()

    def add(self, entity: object) -> None:
        self.added.append(entity)

    @contextmanager
    def begin_nested(self) -> Iterator[None]:
        yield
        if self._violated_constraint is not None:
            driver_error = SimpleNamespace(
                diag=SimpleNamespace(constraint_name=self._violated_constraint)
            )
            raise IntegrityError("INSERT INTO users ...", {}, cast(Exception, driver_error))


def _repository(session: FakeSession) -> UserRepository:
    return UserRepository(cast(Session, session))


def test_email_lookup_ignores_case_using_the_unique_index_expression() -> None:
    session = FakeSession()

    assert _repository(session).get_by_email("Ada@Example.com") is None

    [statement] = session.statements
    sql = str(statement.compile(dialect=PGDialect()))  # type: ignore[no-untyped-call]
    assert "WHERE lower(users.email) = lower(%(lower_1)s)" in sql


def test_add_inserts_the_account_in_a_savepoint() -> None:
    session = FakeSession()

    user = _repository(session).add(
        email="ada@example.com", password_hash="hash", role=UserRole.EMPLOYER
    )

    assert session.added == [user]
    assert (user.email, user.password_hash, user.role) == (
        "ada@example.com",
        "hash",
        UserRole.EMPLOYER,
    )


def test_add_reports_a_duplicate_email_detected_by_the_database() -> None:
    session = FakeSession(violated_constraint=EMAIL_LOWER_UNIQUE_INDEX)

    with pytest.raises(EmailAlreadyRegisteredError):
        _repository(session).add(
            email="ada@example.com", password_hash="hash", role=UserRole.CANDIDATE
        )


def test_add_propagates_other_integrity_errors() -> None:
    session = FakeSession(violated_constraint="some_other_constraint")

    with pytest.raises(IntegrityError):
        _repository(session).add(
            email="ada@example.com", password_hash="hash", role=UserRole.CANDIDATE
        )
