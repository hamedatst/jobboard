"""Data access for applications (data-access layer, internal)."""

from sqlalchemy import Select, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from applications.domain import (
    Application,
    ApplicationStatus,
    ApplicationSubmission,
    DuplicateApplicationError,
)
from applications.models import ApplicationRecord
from shared.pagination import Page, PageRequest, fetch_page

# Identifiers are 32-bit INTEGERs; larger values cannot exist.
_MAX_ID = 2**31 - 1


def _to_application(record: ApplicationRecord) -> Application:
    return Application(
        id=record.id,
        job_id=record.job_id,
        candidate_id=record.candidate_id,
        cover_letter=record.cover_letter,
        resume_url=record.resume_url,
        status=ApplicationStatus(record.status),
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


def _newest_first(statement: Select[ApplicationRecord]) -> Select[ApplicationRecord]:
    # The id makes the order total, so pages never overlap or skip records.
    return statement.order_by(ApplicationRecord.created_at.desc(), ApplicationRecord.id.desc())


def _to_page(page: Page[ApplicationRecord]) -> Page[Application]:
    return Page(
        items=[_to_application(record) for record in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


class ApplicationRepository:
    """Reads and writes the ``applications`` table; returns domain objects only."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get(self, application_id: int) -> Application | None:
        if not 1 <= application_id <= _MAX_ID:
            return None
        record = self._session.get(ApplicationRecord, application_id)
        return _to_application(record) if record else None

    def exists(self, job_id: int, candidate_id: int) -> bool:
        statement = select(ApplicationRecord.id).where(
            ApplicationRecord.job_id == job_id,
            ApplicationRecord.candidate_id == candidate_id,
        )
        return self._session.scalar(statement) is not None

    def add(self, job_id: int, candidate_id: int, submission: ApplicationSubmission) -> Application:
        """Insert a new application with the initial status.

        Raises :class:`DuplicateApplicationError` when the unique constraint on
        ``(job_id, candidate_id)`` rejects it, e.g. for concurrent requests.
        """
        record = ApplicationRecord(
            job_id=job_id,
            candidate_id=candidate_id,
            cover_letter=submission.cover_letter,
            resume_url=submission.resume_url,
            status=ApplicationStatus.SUBMITTED.value,
        )
        self._session.add(record)
        try:
            self._session.flush()
        except IntegrityError as error:
            self._session.rollback()
            if self.exists(job_id, candidate_id):
                raise DuplicateApplicationError from error
            raise
        return _to_application(record)

    def update_status(self, application_id: int, status: ApplicationStatus) -> Application:
        """Set the status; the database refreshes ``updated_at`` when it changes."""
        record = self._session.get_one(ApplicationRecord, application_id)
        record.status = status.value
        self._session.flush()
        return _to_application(record)

    def list_by_candidate(
        self, candidate_id: int, request: PageRequest, job_id: int | None = None
    ) -> Page[Application]:
        """The candidate's applications (optionally for one job), newest first."""
        statement = select(ApplicationRecord).where(ApplicationRecord.candidate_id == candidate_id)
        if job_id is not None:
            statement = statement.where(ApplicationRecord.job_id == job_id)
        return _to_page(fetch_page(self._session, _newest_first(statement), request))

    def list_by_job(self, job_id: int, request: PageRequest) -> Page[Application]:
        """All applications for one job, newest first."""
        statement = select(ApplicationRecord).where(ApplicationRecord.job_id == job_id)
        return _to_page(fetch_page(self._session, _newest_first(statement), request))
