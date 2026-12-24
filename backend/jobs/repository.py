"""Data access for job postings (data-access layer, internal)."""

from collections.abc import Collection
from dataclasses import asdict

from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session

from jobs.domain import (
    EmploymentType,
    Job,
    JobChanges,
    JobDetails,
    JobSearch,
    JobStatus,
    WorkMode,
)
from jobs.models import JobRecord
from shared.pagination import Page, PageRequest, fetch_page

# ``jobs.id`` is a 32-bit INTEGER; larger identifiers cannot exist.
_MAX_ID = 2**31 - 1


def _to_job(record: JobRecord) -> Job:
    return Job(
        id=record.id,
        employer_id=record.employer_id,
        title=record.title,
        company_name=record.company_name,
        description=record.description,
        location=record.location,
        work_mode=WorkMode(record.work_mode),
        employment_type=EmploymentType(record.employment_type),
        status=JobStatus(record.status),
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


def _newest_first(statement: Select[JobRecord]) -> Select[JobRecord]:
    # The id makes the order total, so pages never overlap or skip records.
    return statement.order_by(JobRecord.created_at.desc(), JobRecord.id.desc())


def _to_page(page: Page[JobRecord]) -> Page[Job]:
    return Page(
        items=[_to_job(record) for record in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


class JobRepository:
    """Reads and writes the ``jobs`` table; returns domain objects only."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get(self, job_id: int) -> Job | None:
        record = self._get_record(job_id)
        return _to_job(record) if record else None

    def get_many(self, job_ids: Collection[int]) -> dict[int, Job]:
        """The existing jobs among ``job_ids``, by id (one query)."""
        valid_ids = {job_id for job_id in job_ids if 1 <= job_id <= _MAX_ID}
        if not valid_ids:
            return {}
        records = self._session.scalars(select(JobRecord).where(JobRecord.id.in_(valid_ids)))
        return {record.id: _to_job(record) for record in records}

    def add(self, employer_id: int, details: JobDetails, status: JobStatus) -> Job:
        record = JobRecord(employer_id=employer_id, status=status.value, **asdict(details))
        self._session.add(record)
        self._session.flush()
        return _to_job(record)

    def update(self, job_id: int, changes: JobChanges) -> Job:
        """Apply the given changes; ``updated_at`` is set when a value changes."""
        record = self._session.get_one(JobRecord, job_id)
        for field, value in asdict(changes).items():
            if value is not None:
                setattr(record, field, value)
        self._session.flush()
        return _to_job(record)

    def search_published(self, criteria: JobSearch, request: PageRequest) -> Page[Job]:
        """Published jobs matching all criteria (case-insensitive), newest first."""
        statement = select(JobRecord).where(JobRecord.status == JobStatus.PUBLISHED.value)
        if criteria.text:
            statement = statement.where(
                or_(
                    JobRecord.title.icontains(criteria.text, autoescape=True),
                    JobRecord.company_name.icontains(criteria.text, autoescape=True),
                )
            )
        if criteria.location:
            statement = statement.where(
                JobRecord.location.icontains(criteria.location, autoescape=True)
            )
        if criteria.work_mode:
            statement = statement.where(JobRecord.work_mode == criteria.work_mode.value)
        if criteria.employment_type:
            statement = statement.where(JobRecord.employment_type == criteria.employment_type.value)
        return _to_page(fetch_page(self._session, _newest_first(statement), request))

    def list_by_employer(self, employer_id: int, request: PageRequest) -> Page[Job]:
        """All jobs of one employer, published and closed, newest first."""
        statement = select(JobRecord).where(JobRecord.employer_id == employer_id)
        return _to_page(fetch_page(self._session, _newest_first(statement), request))

    def _get_record(self, job_id: int) -> JobRecord | None:
        if not 1 <= job_id <= _MAX_ID:
            return None
        return self._session.get(JobRecord, job_id)
