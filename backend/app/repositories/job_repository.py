"""Data access repository for Job entities."""

from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.db.models import EmploymentType, Job, JobStatus, WorkMode, utc_now


def _escape_like_pattern(value: str) -> str:
    """Escape LIKE/ILIKE wildcard characters so user input matches literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class JobRepository:
    """Encapsulates persistence and search queries for job postings."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, job_id: int) -> Job | None:
        """Retrieve a job posting by primary key."""
        statement = select(Job).where(Job.id == job_id)
        return self._session.scalar(statement)

    def create_job(
        self,
        employer_id: int,
        title: str,
        company_name: str,
        description: str,
        location: str,
        work_mode: WorkMode,
        employment_type: EmploymentType,
    ) -> Job:
        """Persist a new published job posting."""
        now = utc_now()
        job = Job(
            employer_id=employer_id,
            title=title,
            company_name=company_name,
            description=description,
            location=location,
            work_mode=work_mode.value,
            employment_type=employment_type.value,
            status=JobStatus.PUBLISHED.value,
            created_at=now,
            updated_at=now,
        )
        self._session.add(job)
        self._session.commit()
        self._session.refresh(job)
        return job

    def update_job(self, job: Job, updates: dict[str, Any]) -> Job:
        """Apply field changes to an existing job posting and update its timestamp."""
        for field_name, field_value in updates.items():
            setattr(job, field_name, field_value)
        job.updated_at = utc_now()
        self._session.add(job)
        self._session.commit()
        self._session.refresh(job)
        return job

    def search_published_jobs(
        self,
        *,
        query: str | None,
        location: str | None,
        work_mode: WorkMode | None,
        employment_type: EmploymentType | None,
        page: int,
        page_size: int,
    ) -> tuple[list[Job], int]:
        """Return paginated published jobs matching all supplied filters, newest first."""
        filters: list[ColumnElement[bool]] = [Job.status == JobStatus.PUBLISHED.value]

        if query:
            pattern = f"%{_escape_like_pattern(query)}%"
            filters.append(
                or_(
                    Job.title.ilike(pattern, escape="\\"),
                    Job.company_name.ilike(pattern, escape="\\"),
                )
            )

        if location:
            location_pattern = f"%{_escape_like_pattern(location)}%"
            filters.append(Job.location.ilike(location_pattern, escape="\\"))

        if work_mode is not None:
            filters.append(Job.work_mode == work_mode.value)

        if employment_type is not None:
            filters.append(Job.employment_type == employment_type.value)

        return self._paginate_jobs(filters=filters, page=page, page_size=page_size)

    def list_by_employer(
        self,
        *,
        employer_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[Job], int]:
        """Return paginated published and closed jobs owned by the specified employer."""
        filters: list[ColumnElement[bool]] = [Job.employer_id == employer_id]
        return self._paginate_jobs(filters=filters, page=page, page_size=page_size)

    def _paginate_jobs(
        self,
        *,
        filters: list[ColumnElement[bool]],
        page: int,
        page_size: int,
    ) -> tuple[list[Job], int]:
        count_stmt = select(func.count()).select_from(Job).where(*filters)
        total = int(self._session.scalar(count_stmt) or 0)

        items_stmt = (
            select(Job)
            .where(*filters)
            .order_by(Job.created_at.desc(), Job.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list(self._session.scalars(items_stmt).all())
        return items, total
