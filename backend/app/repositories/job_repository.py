"""Data access for job postings."""

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import InstrumentedAttribute, Session

from app.db.models import Job
from app.domain.enums import JobStatus
from app.domain.jobs import JobDraft, JobSearchCriteria
from app.domain.pagination import Page, PageRequest

_LIKE_ESCAPE = "\\"


def _escape_like(text: str) -> str:
    """Make ``%`` and ``_`` in user input match literally."""
    return (
        text.replace(_LIKE_ESCAPE, _LIKE_ESCAPE * 2)
        .replace("%", _LIKE_ESCAPE + "%")
        .replace("_", _LIKE_ESCAPE + "_")
    )


def _contains(column: InstrumentedAttribute[str], text: str) -> ColumnElement[bool]:
    """Case-insensitive substring match."""
    return column.ilike(f"%{_escape_like(text)}%", escape=_LIKE_ESCAPE)


def _search_conditions(criteria: JobSearchCriteria) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = [Job.status == JobStatus.PUBLISHED]
    if criteria.text:
        conditions.append(
            _contains(Job.title, criteria.text) | _contains(Job.company_name, criteria.text)
        )
    if criteria.location:
        conditions.append(_contains(Job.location, criteria.location))
    if criteria.work_mode is not None:
        conditions.append(Job.work_mode == criteria.work_mode)
    if criteria.employment_type is not None:
        conditions.append(Job.employment_type == criteria.employment_type)
    return conditions


class JobRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, *, employer_id: int, draft: JobDraft) -> Job:
        """Insert a job; the database assigns the id, status default, and timestamps."""
        job = Job(
            employer_id=employer_id,
            title=draft.title,
            company_name=draft.company_name,
            description=draft.description,
            location=draft.location,
            work_mode=draft.work_mode,
            employment_type=draft.employment_type,
            status=JobStatus.PUBLISHED,
        )
        self._session.add(job)
        self._session.flush()
        self._session.refresh(job)
        return job

    def get_by_id(self, job_id: int) -> Job | None:
        return self._session.get(Job, job_id)

    def save(self, job: Job) -> Job:
        """Write pending changes of ``job`` and reload database-generated values."""
        self._session.flush()
        self._session.refresh(job)
        return job

    def search_published(self, criteria: JobSearchCriteria, request: PageRequest) -> Page[Job]:
        return self._page(_search_conditions(criteria), request)

    def list_by_employer(self, employer_id: int, request: PageRequest) -> Page[Job]:
        return self._page([Job.employer_id == employer_id], request)

    def _page(self, conditions: list[ColumnElement[bool]], request: PageRequest) -> Page[Job]:
        total = self._session.scalar(select(func.count()).select_from(Job).where(*conditions))
        # Newest first; the id breaks ties so pages never overlap or skip rows.
        statement = (
            select(Job)
            .where(*conditions)
            .order_by(Job.created_at.desc(), Job.id.desc())
            .offset(request.offset)
            .limit(request.page_size)
        )
        items = self._session.scalars(statement).all()
        return Page(items=items, total=total or 0, request=request)
