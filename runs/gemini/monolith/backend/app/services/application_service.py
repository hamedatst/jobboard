"""Application service for submitting, tracking, and reviewing job applications."""

from dataclasses import dataclass
from datetime import UTC, datetime

from app.db.models.application import Application, ApplicationStatus
from app.db.models.job import Job, JobStatus
from app.db.models.user import User, UserRole
from app.repositories.application_repository import (
    ApplicationRepository,
    DuplicateApplicationIntegrityError,
)
from app.repositories.job_repository import JobRepository
from app.services.auth_service import AuthenticatedUser, AuthService
from app.services.exceptions import (
    DuplicateApplicationError,
    JobClosedError,
    NotFoundError,
)


@dataclass(frozen=True, slots=True)
class ApplicationRecord:
    """Domain representation of a submitted job application."""

    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class CandidateApplicationRecord:
    """Candidate view of an application including job context."""

    id: int
    job_id: int
    candidate_id: int
    job_title: str
    company_name: str
    job_status: JobStatus
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class EmployerApplicantRecord:
    """Employer view of an application including candidate email."""

    id: int
    job_id: int
    candidate_id: int
    candidate_email: str
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class PaginatedCandidateApplications:
    """Paginated candidate application listing."""

    items: list[CandidateApplicationRecord]
    page: int
    page_size: int
    total: int


@dataclass(frozen=True, slots=True)
class PaginatedEmployerApplicants:
    """Paginated employer applicant listing."""

    items: list[EmployerApplicantRecord]
    page: int
    page_size: int
    total: int


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _to_application_record(application: Application) -> ApplicationRecord:
    return ApplicationRecord(
        id=application.id,
        job_id=application.job_id,
        candidate_id=application.candidate_id,
        cover_letter=application.cover_letter,
        resume_url=application.resume_url,
        status=ApplicationStatus(application.status),
        created_at=_ensure_utc(application.created_at),
        updated_at=_ensure_utc(application.updated_at),
    )


def _to_candidate_record(application: Application, job: Job) -> CandidateApplicationRecord:
    return CandidateApplicationRecord(
        id=application.id,
        job_id=application.job_id,
        candidate_id=application.candidate_id,
        job_title=job.title,
        company_name=job.company_name,
        job_status=JobStatus(job.status),
        cover_letter=application.cover_letter,
        resume_url=application.resume_url,
        status=ApplicationStatus(application.status),
        created_at=_ensure_utc(application.created_at),
        updated_at=_ensure_utc(application.updated_at),
    )


def _to_employer_record(application: Application, candidate: User) -> EmployerApplicantRecord:
    return EmployerApplicantRecord(
        id=application.id,
        job_id=application.job_id,
        candidate_id=application.candidate_id,
        candidate_email=candidate.email,
        cover_letter=application.cover_letter,
        resume_url=application.resume_url,
        status=ApplicationStatus(application.status),
        created_at=_ensure_utc(application.created_at),
        updated_at=_ensure_utc(application.updated_at),
    )


class ApplicationService:
    """Implements candidate application submission/tracking and employer review use cases."""

    def __init__(
        self,
        *,
        application_repository: ApplicationRepository,
        job_repository: JobRepository,
    ) -> None:
        self._application_repository = application_repository
        self._job_repository = job_repository

    def submit_application(
        self,
        *,
        job_id: int,
        candidate: AuthenticatedUser,
        cover_letter: str,
        resume_url: str | None,
    ) -> ApplicationRecord:
        """Submit a new application from a Candidate for a Published job."""
        AuthService.ensure_role(candidate, (UserRole.CANDIDATE,))

        job = self._job_repository.get_by_id(job_id)
        if job is None:
            raise NotFoundError("Job posting not found.")

        if job.status != JobStatus.PUBLISHED.value:
            raise JobClosedError("This job posting is closed and no longer accepts applications.")

        existing = self._application_repository.get_by_job_and_candidate(
            job_id=job_id,
            candidate_id=candidate.id,
        )
        if existing is not None:
            raise DuplicateApplicationError("You have already applied to this job posting.")

        try:
            created = self._application_repository.create(
                job_id=job_id,
                candidate_id=candidate.id,
                cover_letter=cover_letter.strip(),
                resume_url=resume_url.strip() if resume_url is not None else None,
            )
        except DuplicateApplicationIntegrityError as exc:
            raise DuplicateApplicationError(
                "You have already applied to this job posting."
            ) from exc

        return _to_application_record(created)

    def list_candidate_applications(
        self,
        *,
        candidate: AuthenticatedUser,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedCandidateApplications:
        """List paginated applications submitted by the authenticated Candidate."""
        AuthService.ensure_role(candidate, (UserRole.CANDIDATE,))
        rows, total = self._application_repository.list_by_candidate(
            candidate_id=candidate.id,
            page=page,
            page_size=page_size,
        )
        return PaginatedCandidateApplications(
            items=[_to_candidate_record(app, job) for app, job in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    def list_job_applicants(
        self,
        *,
        job_id: int,
        employer: AuthenticatedUser,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedEmployerApplicants:
        """List paginated applicants for a job owned by the authenticated Employer."""
        AuthService.ensure_role(employer, (UserRole.EMPLOYER,))

        job = self._job_repository.get_by_id(job_id)
        if job is None:
            raise NotFoundError("Job posting not found.")

        AuthService.ensure_owner(actor_id=employer.id, owner_id=job.employer_id)

        rows, total = self._application_repository.list_by_job(
            job_id=job_id,
            page=page,
            page_size=page_size,
        )
        return PaginatedEmployerApplicants(
            items=[_to_employer_record(app, candidate) for app, candidate in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    def update_application_status(
        self,
        *,
        application_id: int,
        employer: AuthenticatedUser,
        status: str,
    ) -> ApplicationRecord:
        """Update the review status of an application belonging to an employer's own job."""
        AuthService.ensure_role(employer, (UserRole.EMPLOYER,))

        record = self._application_repository.get_by_id_with_job(application_id)
        if record is None:
            raise NotFoundError("Application not found.")

        application, job = record
        AuthService.ensure_owner(actor_id=employer.id, owner_id=job.employer_id)

        resolved_status = ApplicationStatus(status)
        updated = self._application_repository.update_status(
            application,
            status=resolved_status.value,
        )
        return _to_application_record(updated)
