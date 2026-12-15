"""Data access repository for Job entities."""

from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db.models.job import Job, JobStatus


def _escape_like_pattern(value: str) -> str:
    """Escape SQL LIKE metacharacters so user input matches literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class JobRepository:
    """Encapsulates PostgreSQL persistence and query operations for Job records."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, job_id: int) -> Job | None:
        """Return a job by primary key, or None if not found."""
        return self._session.get(Job, job_id)

    def create(
        self,
        *,
        employer_id: int,
        title: str,
        company_name: str,
        description: str,
        location: str,
        work_mode: str,
        employment_type: str,
    ) -> Job:
        """Persist a new Published job posting and return the refreshed ORM entity."""
        now = datetime.now(UTC)
        job = Job(
            employer_id=employer_id,
            title=title,
            company_name=company_name,
            description=description,
            location=location,
            work_mode=work_mode,
            employment_type=employment_type,
            status=JobStatus.PUBLISHED.value,
            created_at=now,
            updated_at=now,
        )
        self._session.add(job)
        self._session.commit()
        self._session.refresh(job)
        return job

    def update(self, job: Job, updates: dict[str, str]) -> Job:
        """Apply field updates to an existing Job record and persist them."""
        for field_name, field_value in updates.items():
            setattr(job, field_name, field_value)
        job.updated_at = datetime.now(UTC)
        self._session.add(job)
        self._session.commit()
        self._session.refresh(job)
        return job

    def list_public(
        self,
        *,
        q: str | None = None,
        location: str | None = None,
        work_mode: str | None = None,
        employment_type: str | None = None,
        page: int = 1,
        page_size: int = 10,
    ) -> tuple[list[Job], int]:
        """Return paginated Published jobs ordered newest-first plus total count."""
        conditions = [Job.status == JobStatus.PUBLISHED.value]

        if q:
            escaped_q = _escape_like_pattern(q.lower())
            pattern = f"%{escaped_q}%"
            conditions.append(
                or_(
                    func.lower(Job.title).like(pattern, escape="\\"),
                    func.lower(Job.company_name).like(pattern, escape="\\"),
                )
            )

        if location:
            escaped_location = _escape_like_pattern(location.lower())
            conditions.append(
                func.lower(Job.location).like(f"%{escaped_location}%", escape="\\")
            )

        if work_mode:
            conditions.append(Job.work_mode == work_mode)

        if employment_type:
            conditions.append(Job.employment_type == employment_type)

        count_stmt = select(func.count()).select_from(Job).where(*conditions)
        total = int(self._session.execute(count_stmt).scalar_one())

        offset = (page - 1) * page_size
        items_stmt = (
            select(Job)
            .where(*conditions)
            .order_by(Job.created_at.desc(), Job.id.desc())
            .offset(offset)
            .limit(page_size)
        )
        items = list(self._session.execute(items_stmt).scalars().all())
        return items, total

    def list_by_employer(
        self,
        *,
        employer_id: int,
        page: int = 1,
        page_size: int = 10,
    ) -> tuple[list[Job], int]:
        """Return paginated jobs owned by an employer (Published and Closed), newest-first."""
        count_stmt = (
            select(func.count()).select_from(Job).where(Job.employer_id == employer_id)
        )
        total = int(self._session.execute(count_stmt).scalar_one())

        offset = (page - 1) * page_size
        items_stmt = (
            select(Job)
            .where(Job.employer_id == employer_id)
            .order_by(Job.created_at.desc(), Job.id.desc())
            .offset(offset)
            .limit(page_size)
        )
        items = list(self._session.execute(items_stmt).scalars().all())
        return items, total
