"""Application service layer for application submission, tracking, and review."""

from dataclasses import dataclass
from typing import Protocol

from app.db.models import Application, ApplicationStatus, JobStatus, User, UserRole
from app.repositories.application_repository import (
    CandidateApplicationRecord,
    EmployerApplicationRecord,
)
from app.services.exceptions import (
    AuthorizationError,
    DuplicateApplicationError,
    JobClosedError,
    ResourceNotFoundError,
)
from app.services.job_service import JobRepositoryProtocol


class ApplicationRepositoryProtocol(Protocol):
    """Data access contract required by ApplicationService."""

    def get_by_id(self, application_id: int) -> Application | None:
        """Retrieve an application by primary key."""
        ...

    def get_by_job_and_candidate(self, job_id: int, candidate_id: int) -> Application | None:
        """Retrieve an existing application for a job and candidate pair."""
        ...

    def create_application(
        self,
        *,
        job_id: int,
        candidate_id: int,
        cover_letter: str,
        resume_url: str | None,
    ) -> Application:
        """Persist a new job application."""
        ...

    def list_by_candidate(
        self,
        *,
        candidate_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[CandidateApplicationRecord], int]:
        """Return paginated candidate applications."""
        ...

    def list_by_job(
        self,
        *,
        job_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[EmployerApplicationRecord], int]:
        """Return paginated applications for a job."""
        ...

    def update_status(
        self,
        application: Application,
        status: ApplicationStatus,
    ) -> Application:
        """Update the review status of an application."""
        ...


@dataclass(frozen=True, slots=True)
class PaginatedCandidateApplicationsResult:
    """Paginated candidate application records."""

    items: list[CandidateApplicationRecord]
    page: int
    page_size: int
    total: int


@dataclass(frozen=True, slots=True)
class PaginatedEmployerApplicationsResult:
    """Paginated employer applicant records."""

    items: list[EmployerApplicationRecord]
    page: int
    page_size: int
    total: int


class ApplicationService:
    """Implements job application submission, tracking, and employer review workflows."""

    def __init__(
        self,
        application_repository: ApplicationRepositoryProtocol,
        job_repository: JobRepositoryProtocol,
    ) -> None:
        self._application_repository = application_repository
        self._job_repository = job_repository

    def submit_application(
        self,
        *,
        job_id: int,
        candidate: User,
        cover_letter: str,
        resume_url: str | None = None,
    ) -> Application:
        """Submit an application as an authenticated Candidate for a published job."""
        if UserRole(candidate.role) != UserRole.CANDIDATE:
            raise AuthorizationError("Only candidates can submit job applications.")

        job = self._job_repository.get_by_id(job_id)
        if job is None:
            raise ResourceNotFoundError("Job posting not found.")

        if job.status == JobStatus.CLOSED.value:
            raise JobClosedError("Cannot submit an application to a closed job posting.")

        existing = self._application_repository.get_by_job_and_candidate(
            job_id=job_id,
            candidate_id=candidate.id,
        )
        if existing is not None:
            raise DuplicateApplicationError("You have already applied for this job posting.")

        return self._application_repository.create_application(
            job_id=job_id,
            candidate_id=candidate.id,
            cover_letter=cover_letter,
            resume_url=resume_url,
        )

    def list_candidate_applications(
        self,
        *,
        candidate: User,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedCandidateApplicationsResult:
        """List paginated applications submitted by the authenticated candidate."""
        if UserRole(candidate.role) != UserRole.CANDIDATE:
            raise AuthorizationError("Only candidates can view personal applications.")

        items, total = self._application_repository.list_by_candidate(
            candidate_id=candidate.id,
            page=page,
            page_size=page_size,
        )
        return PaginatedCandidateApplicationsResult(
            items=items,
            page=page,
            page_size=page_size,
            total=total,
        )

    def list_job_applications(
        self,
        *,
        job_id: int,
        employer: User,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedEmployerApplicationsResult:
        """List paginated applications for an employer-owned job posting."""
        if UserRole(employer.role) != UserRole.EMPLOYER:
            raise AuthorizationError("Only employers can view job applicants.")

        job = self._job_repository.get_by_id(job_id)
        if job is None:
            raise ResourceNotFoundError("Job posting not found.")

        if job.employer_id != employer.id:
            raise AuthorizationError("You do not have permission to view applicants for this job.")

        items, total = self._application_repository.list_by_job(
            job_id=job_id,
            page=page,
            page_size=page_size,
        )
        return PaginatedEmployerApplicationsResult(
            items=items,
            page=page,
            page_size=page_size,
            total=total,
        )

    def update_application_status(
        self,
        *,
        application_id: int,
        employer: User,
        status: ApplicationStatus,
    ) -> Application:
        """Update an application's status when called by the owning job's employer."""
        if UserRole(employer.role) != UserRole.EMPLOYER:
            raise AuthorizationError("Only employers can update application statuses.")

        application = self._application_repository.get_by_id(application_id)
        if application is None:
            raise ResourceNotFoundError("Application not found.")

        job = self._job_repository.get_by_id(application.job_id)
        if job is None:
            raise ResourceNotFoundError("Job posting not found.")

        if job.employer_id != employer.id:
            raise AuthorizationError(
                "You do not have permission to update applications for this job."
            )

        return self._application_repository.update_status(application, status)
