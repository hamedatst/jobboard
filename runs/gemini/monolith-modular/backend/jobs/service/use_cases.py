"""Use cases, business rules, permissions, and ownership checks for the `jobs` module."""

from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from identity.public import UserRole
from jobs.data import repository
from jobs.data.models import Job
from jobs.service.types import (
    EmploymentType,
    JobPage,
    JobRecord,
    JobStatus,
    JobSummary,
    WorkMode,
)
from shared.errors import ForbiddenError, NotFoundError
from shared.security import AuthenticatedPrincipal


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _to_job_record(job: Job) -> JobRecord:
    return JobRecord(
        id=job.id,
        employer_id=job.employer_id,
        title=job.title,
        company_name=job.company_name,
        description=job.description,
        location=job.location,
        work_mode=WorkMode(job.work_mode),
        employment_type=EmploymentType(job.employment_type),
        status=JobStatus(job.status),
        created_at=_ensure_utc(job.created_at),
        updated_at=_ensure_utc(job.updated_at),
    )


def _to_job_summary(job: Job) -> JobSummary:
    return JobSummary(
        id=job.id,
        employer_id=job.employer_id,
        title=job.title,
        status=JobStatus(job.status),
    )


def _require_employer(principal: AuthenticatedPrincipal) -> None:
    if principal.role != UserRole.EMPLOYER:
        raise ForbiddenError("Only employers can perform this action.")


def search_public_jobs(
    db: Session,
    *,
    query: str | None = None,
    location: str | None = None,
    work_mode: WorkMode | None = None,
    employment_type: EmploymentType | None = None,
    page: int = 1,
    page_size: int = 10,
) -> JobPage:
    """Browse and filter published job postings ordered newest first."""
    cleaned_query = query.strip() if query else None
    cleaned_location = location.strip() if location else None

    rows, total = repository.list_public_jobs(
        db,
        query=cleaned_query or None,
        location=cleaned_location or None,
        work_mode=work_mode.value if work_mode else None,
        employment_type=employment_type.value if employment_type else None,
        page=page,
        page_size=page_size,
    )
    return JobPage(
        items=[_to_job_record(row) for row in rows],
        page=page,
        page_size=page_size,
        total=total,
    )


def get_job_detail(
    db: Session,
    *,
    job_id: int,
    principal: AuthenticatedPrincipal | None = None,
) -> JobRecord:
    """Fetch complete details of a published job, or a closed job for its owning employer."""
    job = repository.get_job_by_id(db, job_id)
    if job is None:
        raise NotFoundError("Job posting not found.")

    if job.status != JobStatus.PUBLISHED.value:
        is_owner = (
            principal is not None
            and principal.role == UserRole.EMPLOYER
            and principal.user_id == job.employer_id
        )
        if not is_owner:
            raise NotFoundError("Job posting not found.")

    return _to_job_record(job)


def create_job(
    db: Session,
    *,
    principal: AuthenticatedPrincipal,
    title: str,
    company_name: str,
    description: str,
    location: str,
    work_mode: WorkMode,
    employment_type: EmploymentType,
) -> JobRecord:
    """Create a new published job owned by the authenticated employer."""
    _require_employer(principal)

    created = repository.create_job(
        db,
        employer_id=principal.user_id,
        title=title.strip(),
        company_name=company_name.strip(),
        description=description.strip(),
        location=location.strip(),
        work_mode=work_mode.value,
        employment_type=employment_type.value,
        status=JobStatus.PUBLISHED.value,
    )
    return _to_job_record(created)


def update_owned_job(
    db: Session,
    *,
    principal: AuthenticatedPrincipal,
    job_id: int,
    title: str | None = None,
    company_name: str | None = None,
    description: str | None = None,
    location: str | None = None,
    work_mode: WorkMode | None = None,
    employment_type: EmploymentType | None = None,
    status: JobStatus | None = None,
) -> JobRecord:
    """Update fields or close an employer-owned job posting."""
    _require_employer(principal)

    job = repository.get_job_by_id(db, job_id)
    if job is None:
        raise NotFoundError("Job posting not found.")

    if job.employer_id != principal.user_id:
        raise ForbiddenError("You can only modify your own job postings.")

    updates: dict[str, str] = {}
    if title is not None:
        updates["title"] = title.strip()
    if company_name is not None:
        updates["company_name"] = company_name.strip()
    if description is not None:
        updates["description"] = description.strip()
    if location is not None:
        updates["location"] = location.strip()
    if work_mode is not None:
        updates["work_mode"] = work_mode.value
    if employment_type is not None:
        updates["employment_type"] = employment_type.value
    if status is not None:
        updates["status"] = status.value

    if not updates:
        return _to_job_record(job)

    updated = repository.update_job(db, job, updates=updates)
    return _to_job_record(updated)


def list_employer_owned_jobs(
    db: Session,
    *,
    principal: AuthenticatedPrincipal,
    page: int = 1,
    page_size: int = 10,
) -> JobPage:
    """Return all published and closed jobs belonging to the authenticated employer."""
    _require_employer(principal)

    rows, total = repository.list_employer_jobs(
        db,
        employer_id=principal.user_id,
        page=page,
        page_size=page_size,
    )
    return JobPage(
        items=[_to_job_record(row) for row in rows],
        page=page,
        page_size=page_size,
        total=total,
    )


def get_job_summary(db: Session, job_id: int) -> JobSummary | None:
    """Look up a public job summary by ID for cross-module consumers."""
    job = repository.get_job_by_id(db, job_id)
    if job is None:
        return None
    return _to_job_summary(job)


def get_job_summaries_by_ids(db: Session, job_ids: Sequence[int]) -> dict[int, JobSummary]:
    """Batch-load public job summaries keyed by job ID for cross-module consumers."""
    jobs = repository.get_jobs_by_ids(db, job_ids)
    return {job.id: _to_job_summary(job) for job in jobs}
