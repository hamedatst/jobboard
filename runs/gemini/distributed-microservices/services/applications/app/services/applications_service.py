import time
from dataclasses import dataclass
from uuid import UUID

from app.db.models import JobProjection
from app.repositories.application_repository import (
    ApplicationRecord,
    ApplicationRepository,
    DuplicateApplicationRepositoryError,
)


class JobNotFoundError(Exception):
    """Raised when no matching job projection exists in the local read model."""


class JobClosedError(Exception):
    """Raised when attempting to submit an application to a closed job."""


class DuplicateApplicationError(Exception):
    """Raised when a candidate attempts to apply twice for the same job."""


class ApplicationNotFoundError(Exception):
    """Raised when an application record cannot be found."""


class JobOwnershipError(Exception):
    """Raised when an employer attempts to access or modify applications for another's job."""


@dataclass(frozen=True)
class PaginatedApplications:
    items: list[ApplicationRecord]
    page: int
    page_size: int
    total: int


class ApplicationsService:
    """Use-case layer for application submission, tracking, review, and status updates."""

    def __init__(
        self,
        *,
        application_repository: ApplicationRepository,
        projection_wait_attempts: int = 8,
        projection_wait_interval_seconds: float = 0.05,
    ) -> None:
        self._repo = application_repository
        self._projection_wait_attempts = projection_wait_attempts
        self._projection_wait_interval_seconds = projection_wait_interval_seconds

    def _get_job_projection_with_grace(self, job_id: UUID) -> JobProjection | None:
        projection = self._repo.get_job_projection(job_id)
        if projection is not None:
            return projection

        # Bounded local DB retry allows in-flight broker events to commit without calling Jobs.
        for _ in range(self._projection_wait_attempts):
            time.sleep(self._projection_wait_interval_seconds)
            projection = self._repo.get_job_projection(job_id)
            if projection is not None:
                return projection
        return None

    def submit_application(
        self,
        *,
        job_id: UUID,
        candidate_id: UUID,
        candidate_email: str,
        cover_letter: str,
        resume_url: str | None,
    ) -> ApplicationRecord:
        projection = self._get_job_projection_with_grace(job_id)
        if projection is None:
            raise JobNotFoundError("Job posting not found.")
        if projection.status != "Published":
            raise JobClosedError("This job posting is closed and no longer accepts applications.")

        if self._repo.exists_for_job_and_candidate(job_id=job_id, candidate_id=candidate_id):
            raise DuplicateApplicationError("You have already applied for this job.")

        try:
            application = self._repo.create(
                job_id=job_id,
                candidate_id=candidate_id,
                candidate_email=candidate_email,
                cover_letter=cover_letter,
                resume_url=resume_url,
            )
        except DuplicateApplicationRepositoryError as exc:
            raise DuplicateApplicationError("You have already applied for this job.") from exc

        return ApplicationRecord(
            application=application,
            job_title=projection.title,
            company_name=projection.company_name,
            job_status=projection.status,
        )

    def list_candidate_applications(
        self,
        *,
        candidate_id: UUID,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedApplications:
        items, total = self._repo.list_by_candidate(
            candidate_id=candidate_id,
            page=page,
            page_size=page_size,
        )
        return PaginatedApplications(items=items, page=page, page_size=page_size, total=total)

    def list_job_applicants(
        self,
        *,
        job_id: UUID,
        employer_id: UUID,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedApplications:
        projection = self._get_job_projection_with_grace(job_id)
        if projection is None:
            raise JobNotFoundError("Job posting not found.")
        if projection.employer_id != employer_id:
            raise JobOwnershipError(
                "You do not have permission to view applications for this job."
            )

        items, total = self._repo.list_by_job(
            job_id=job_id,
            page=page,
            page_size=page_size,
        )
        return PaginatedApplications(items=items, page=page, page_size=page_size, total=total)

    def update_application_status(
        self,
        *,
        application_id: UUID,
        employer_id: UUID,
        new_status: str,
    ) -> ApplicationRecord:
        existing = self._repo.get_by_id(application_id)
        if existing is None:
            raise ApplicationNotFoundError("Application not found.")

        projection = self._repo.get_job_projection(existing.application.job_id)
        if projection is None or projection.employer_id != employer_id:
            raise JobOwnershipError(
                "You do not have permission to update this application's status."
            )

        updated = self._repo.update_status(
            application_id=application_id,
            new_status=new_status,
        )
        if updated is None:
            raise ApplicationNotFoundError("Application not found.")
        return updated
