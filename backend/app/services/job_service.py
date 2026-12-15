"""Application service for job posting, management, and public search."""

from dataclasses import dataclass
from datetime import UTC, datetime

from app.db.models.job import EmploymentType, Job, JobStatus, WorkMode
from app.db.models.user import UserRole
from app.repositories.job_repository import JobRepository
from app.services.auth_service import AuthenticatedUser, AuthService
from app.services.exceptions import NotFoundError


@dataclass(frozen=True, slots=True)
class JobRecord:
    """Domain representation of a job posting."""

    id: int
    employer_id: int
    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkMode
    employment_type: EmploymentType
    status: JobStatus
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class PaginatedJobs:
    """Paginated collection of JobRecord items."""

    items: list[JobRecord]
    page: int
    page_size: int
    total: int


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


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


class JobService:
    """Implements employer job management and public job search use cases."""

    def __init__(self, *, job_repository: JobRepository) -> None:
        self._job_repository = job_repository

    def create_job(
        self,
        *,
        employer: AuthenticatedUser,
        title: str,
        company_name: str,
        description: str,
        location: str,
        work_mode: str,
        employment_type: str,
    ) -> JobRecord:
        """Create a new Published job posting owned by the authenticated Employer."""
        AuthService.ensure_role(employer, (UserRole.EMPLOYER,))
        created = self._job_repository.create(
            employer_id=employer.id,
            title=title.strip(),
            company_name=company_name.strip(),
            description=description.strip(),
            location=location.strip(),
            work_mode=WorkMode(work_mode).value,
            employment_type=EmploymentType(employment_type).value,
        )
        return _to_job_record(created)

    def get_job(
        self,
        job_id: int,
        *,
        viewer: AuthenticatedUser | None = None,
    ) -> JobRecord:
        """Retrieve a published job posting, or a closed job only for its owning employer."""
        job = self._job_repository.get_by_id(job_id)
        if job is None:
            raise NotFoundError("Job posting not found.")

        if job.status != JobStatus.PUBLISHED.value:
            is_owning_employer = (
                viewer is not None
                and viewer.role == UserRole.EMPLOYER
                and viewer.id == job.employer_id
            )
            if not is_owning_employer:
                raise NotFoundError("Job posting not found.")

        return _to_job_record(job)

    def update_job(
        self,
        *,
        job_id: int,
        employer: AuthenticatedUser,
        updates: dict[str, str],
    ) -> JobRecord:
        """Update or close an employer-owned job posting."""
        AuthService.ensure_role(employer, (UserRole.EMPLOYER,))
        job = self._job_repository.get_by_id(job_id)
        if job is None:
            raise NotFoundError("Job posting not found.")

        AuthService.ensure_owner(actor_id=employer.id, owner_id=job.employer_id)

        sanitized: dict[str, str] = {}
        for key, value in updates.items():
            if key in {"title", "company_name", "description", "location"}:
                sanitized[key] = value.strip()
            elif key == "work_mode":
                sanitized[key] = WorkMode(value).value
            elif key == "employment_type":
                sanitized[key] = EmploymentType(value).value
            elif key == "status":
                sanitized[key] = JobStatus(value).value

        if not sanitized:
            return _to_job_record(job)

        updated = self._job_repository.update(job, sanitized)
        return _to_job_record(updated)

    def list_public_jobs(
        self,
        *,
        q: str | None = None,
        location: str | None = None,
        work_mode: str | None = None,
        employment_type: str | None = None,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedJobs:
        """Search and filter published jobs ordered newest first."""
        normalized_q = q.strip() if q and q.strip() else None
        normalized_location = location.strip() if location and location.strip() else None
        normalized_work_mode = WorkMode(work_mode).value if work_mode else None
        normalized_employment_type = (
            EmploymentType(employment_type).value if employment_type else None
        )

        items, total = self._job_repository.list_public(
            q=normalized_q,
            location=normalized_location,
            work_mode=normalized_work_mode,
            employment_type=normalized_employment_type,
            page=page,
            page_size=page_size,
        )
        return PaginatedJobs(
            items=[_to_job_record(job) for job in items],
            page=page,
            page_size=page_size,
            total=total,
        )

    def list_employer_jobs(
        self,
        *,
        employer: AuthenticatedUser,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedJobs:
        """List all jobs owned by the authenticated Employer, including Closed postings."""
        AuthService.ensure_role(employer, (UserRole.EMPLOYER,))
        items, total = self._job_repository.list_by_employer(
            employer_id=employer.id,
            page=page,
            page_size=page_size,
        )
        return PaginatedJobs(
            items=[_to_job_record(job) for job in items],
            page=page,
            page_size=page_size,
            total=total,
        )
