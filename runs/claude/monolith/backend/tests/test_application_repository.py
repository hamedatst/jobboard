"""Database-free tests of the application repository's SQL and duplicate translation."""

from types import SimpleNamespace
from typing import Any, cast

import pytest
from sqlalchemy.dialects.postgresql.base import PGDialect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.domain.applications import ApplicationDraft
from app.domain.errors import ApplicationAlreadyExistsError
from app.domain.pagination import PageRequest
from app.repositories.application_repository import (
    ONE_APPLICATION_PER_JOB_CONSTRAINT,
    ApplicationRepository,
)

DRAFT = ApplicationDraft(cover_letter="x" * 20, resume_url=None)


class CapturingSession:
    def __init__(self) -> None:
        self.statements: list[Any] = []

    def scalar(self, statement: Any) -> int:
        self.statements.append(statement)
        return 0

    def execute(self, statement: Any) -> list[Any]:
        self.statements.append(statement)
        return []


def _sql(statement: Any) -> str:
    dialect = PGDialect()  # type: ignore[no-untyped-call]
    return str(statement.compile(dialect=dialect, compile_kwargs={"literal_binds": True}))


def test_candidate_list_joins_the_job_and_pages_newest_first() -> None:
    session = CapturingSession()

    ApplicationRepository(cast(Session, session)).list_for_candidate(5, PageRequest(2, 3))

    select, count = (_sql(statement) for statement in session.statements)
    assert "jobs.title, jobs.company_name, jobs.status" in select
    assert "JOIN jobs ON applications.job_id = jobs.id" in select
    assert "WHERE applications.candidate_id = 5" in select
    assert "ORDER BY applications.created_at DESC, applications.id DESC" in select
    assert "LIMIT 3 OFFSET 3" in select
    assert "count(*)" in count
    assert "WHERE applications.candidate_id = 5" in count


def test_applicant_list_joins_the_candidate_email_only() -> None:
    session = CapturingSession()

    ApplicationRepository(cast(Session, session)).list_for_job(7, PageRequest())

    select = _sql(session.statements[0])
    assert "users.email" in select
    assert "password_hash" not in select
    assert "JOIN users ON applications.candidate_id = users.id" in select
    assert "WHERE applications.job_id = 7" in select
    assert "ORDER BY applications.created_at DESC, applications.id DESC" in select


class _Savepoint:
    def __init__(self, error: Exception) -> None:
        self._error = error

    def __enter__(self) -> None:
        return None

    def __exit__(self, *_: object) -> None:
        raise self._error


class FailingInsertSession:
    def __init__(self, error: Exception) -> None:
        self._error = error

    def begin_nested(self) -> _Savepoint:
        return _Savepoint(self._error)

    def add(self, _: object) -> None:
        return None


def _integrity_error(constraint: str) -> IntegrityError:
    original = SimpleNamespace(diag=SimpleNamespace(constraint_name=constraint))
    return IntegrityError("INSERT", {}, cast(Exception, original))


def test_the_unique_constraint_becomes_a_duplicate_application() -> None:
    session = FailingInsertSession(_integrity_error(ONE_APPLICATION_PER_JOB_CONSTRAINT))

    with pytest.raises(ApplicationAlreadyExistsError):
        ApplicationRepository(cast(Session, session)).add(job_id=1, candidate_id=2, draft=DRAFT)


def test_other_integrity_errors_are_not_hidden() -> None:
    session = FailingInsertSession(_integrity_error("fk_applications_job_id_jobs"))

    with pytest.raises(IntegrityError):
        ApplicationRepository(cast(Session, session)).add(job_id=1, candidate_id=2, draft=DRAFT)
