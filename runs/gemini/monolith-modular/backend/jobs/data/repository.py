"""Data-access repository for the `jobs` module (owns the `jobs` table exclusively)."""

from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from jobs.data.models import Job


def get_job_by_id(db: Session, job_id: int) -> Job | None:
    """Fetch a single job posting by primary key."""
    return db.get(Job, job_id)


def get_jobs_by_ids(db: Session, job_ids: Sequence[int]) -> list[Job]:
    """Fetch multiple job postings by primary keys."""
    if not job_ids:
        return []
    stmt = select(Job).where(Job.id.in_(set(job_ids)))
    return list(db.scalars(stmt).all())


def create_job(
    db: Session,
    *,
    employer_id: int,
    title: str,
    company_name: str,
    description: str,
    location: str,
    work_mode: str,
    employment_type: str,
    status: str,
) -> Job:
    """Persist a new job posting."""
    now = datetime.now(UTC)
    job = Job(
        employer_id=employer_id,
        title=title,
        company_name=company_name,
        description=description,
        location=location,
        work_mode=work_mode,
        employment_type=employment_type,
        status=status,
        created_at=now,
        updated_at=now,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def update_job(
    db: Session,
    job: Job,
    *,
    updates: dict[str, str],
) -> Job:
    """Apply validated field updates to an existing job row."""
    for field_name, value in updates.items():
        setattr(job, field_name, value)
    job.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(job)
    return job


def list_public_jobs(
    db: Session,
    *,
    query: str | None,
    location: str | None,
    work_mode: str | None,
    employment_type: str | None,
    page: int,
    page_size: int,
) -> tuple[list[Job], int]:
    """Search published jobs with case-insensitive filters and deterministic pagination."""
    conditions = [Job.status == "Published"]

    if query:
        lowered_query = query.lower()
        conditions.append(
            or_(
                func.lower(Job.title).contains(lowered_query, autoescape=True),
                func.lower(Job.company_name).contains(lowered_query, autoescape=True),
            )
        )

    if location:
        lowered_location = location.lower()
        conditions.append(func.lower(Job.location).contains(lowered_location, autoescape=True))

    if work_mode:
        conditions.append(Job.work_mode == work_mode)

    if employment_type:
        conditions.append(Job.employment_type == employment_type)

    count_stmt = select(func.count()).select_from(Job).where(*conditions)
    total = int(db.scalar(count_stmt) or 0)

    offset = (page - 1) * page_size
    items_stmt = (
        select(Job)
        .where(*conditions)
        .order_by(Job.created_at.desc(), Job.id.desc())
        .offset(offset)
        .limit(page_size)
    )
    items = list(db.scalars(items_stmt).all())
    return items, total


def list_employer_jobs(
    db: Session,
    *,
    employer_id: int,
    page: int,
    page_size: int,
) -> tuple[list[Job], int]:
    """List all jobs (published and closed) owned by a specific employer, newest first."""
    condition = Job.employer_id == employer_id

    count_stmt = select(func.count()).select_from(Job).where(condition)
    total = int(db.scalar(count_stmt) or 0)

    offset = (page - 1) * page_size
    items_stmt = (
        select(Job)
        .where(condition)
        .order_by(Job.created_at.desc(), Job.id.desc())
        .offset(offset)
        .limit(page_size)
    )
    items = list(db.scalars(items_stmt).all())
    return items, total
