"""Application service layer for job management and public search."""

from dataclasses import dataclass
from typing import Any, Protocol

from app.db.models import EmploymentType, Job, JobStatus, User, UserRole, WorkMode
from app.services.exceptions import AuthorizationError, ResourceNotFoundError


class JobRepositoryProtocol(Protocol):
    """Data access contract required by JobService."""

    def get_by_id(self, job_id: int) -> Job | None:
        """Retrieve a job posting by primary key."""
        ...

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
        ...

    def update_job(self, job: Job, updates: dict[str, Any]) -> Job:
        """Persist updates to an existing job posting."""
        ...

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
        """Return paginated published jobs matching optional filters."""
        ...

    def list_by_employer(
        self,
        *,
        employer_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[Job], int]:
        """Return paginated jobs owned by the employer."""
        ...


@dataclass(frozen=True, slots=True)
class PaginatedJobsResult:
    """Paginated job query result returned by JobService."""

    items: list[Job]
    page: int
    page_size: int
    total: int


class JobService:
    """Implements job posting creation, updates, ownership checks, and search."""

    def __init__(self, repository: JobRepositoryProtocol) -> None:
        self._repository = repository

    def create_job(
        self,
        *,
        employer: User,
        title: str,
        company_name: str,
        description: str,
        location: str,
        work_mode: WorkMode,
        employment_type: EmploymentType,
    ) -> Job:
        """Create a new published job posting owned by the authenticated employer."""
        if UserRole(employer.role) != UserRole.EMPLOYER:
            raise AuthorizationError("Only employers can publish job postings.")

        return self._repository.create_job(
            employer_id=employer.id,
            title=title,
            company_name=company_name,
            description=description,
            location=location,
            work_mode=work_mode,
            employment_type=employment_type,
        )

    def get_job_details(self, job_id: int, viewer: User | None = None) -> Job:
        """Retrieve a published job, or a closed job only for its owning employer."""
        job = self._repository.get_by_id(job_id)
        if job is None:
            raise ResourceNotFoundError("Job posting not found.")
        if job.status == JobStatus.CLOSED.value and (
            viewer is None
            or UserRole(viewer.role) != UserRole.EMPLOYER
            or viewer.id != job.employer_id
        ):
            raise ResourceNotFoundError("Job posting not found.")
        return job

    def update_job(
        self,
        *,
        job_id: int,
        employer: User,
        title: str | None = None,
        company_name: str | None = None,
        description: str | None = None,
        location: str | None = None,
        work_mode: WorkMode | None = None,
        employment_type: EmploymentType | None = None,
        status: JobStatus | None = None,
    ) -> Job:
        """Update or close an existing job posting owned by the caller."""
        if UserRole(employer.role) != UserRole.EMPLOYER:
            raise AuthorizationError("Only employers can modify job postings.")

        job = self._repository.get_by_id(job_id)
        if job is None:
            raise ResourceNotFoundError("Job posting not found.")

        if job.employer_id != employer.id:
            raise AuthorizationError("You do not have permission to modify this job posting.")

        updates: dict[str, Any] = {}
        if title is not None:
            updates["title"] = title
        if company_name is not None:
            updates["company_name"] = company_name
        if description is not None:
            updates["description"] = description
        if location is not None:
            updates["location"] = location
        if work_mode is not None:
            updates["work_mode"] = work_mode.value
        if employment_type is not None:
            updates["employment_type"] = employment_type.value
        if status is not None:
            updates["status"] = status.value

        if not updates:
            return job

        return self._repository.update_job(job=job, updates=updates)

    def search_public_jobs(
        self,
        *,
        query: str | None = None,
        location: str | None = None,
        work_mode: WorkMode | None = None,
        employment_type: EmploymentType | None = None,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedJobsResult:
        """Search and paginate published job postings."""
        cleaned_query = query.strip() if query else None
        cleaned_location = location.strip() if location else None

        items, total = self._repository.search_published_jobs(
            query=cleaned_query or None,
            location=cleaned_location or None,
            work_mode=work_mode,
            employment_type=employment_type,
            page=page,
            page_size=page_size,
        )
        return PaginatedJobsResult(
            items=items,
            page=page,
            page_size=page_size,
            total=total,
        )

    def list_employer_jobs(
        self,
        *,
        employer: User,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedJobsResult:
        """List all published and closed jobs owned by the authenticated employer."""
        if UserRole(employer.role) != UserRole.EMPLOYER:
            raise AuthorizationError("Only employers can view employer job listings.")

        items, total = self._repository.list_by_employer(
            employer_id=employer.id,
            page=page,
            page_size=page_size,
        )
        return PaginatedJobsResult(
            items=items,
            page=page,
            page_size=page_size,
            total=total,
        )
