from collections.abc import Callable
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from app.core.security import AuthenticatedUser
from app.db.models import Job
from app.events.contracts import EVENT_JOB_CLOSED, EVENT_JOB_UPDATED
from app.repositories.job_repository import JobRepository


class JobNotFoundError(Exception):
    """Raised when a requested job posting does not exist."""


class JobOwnershipError(Exception):
    """Raised when an employer attempts to modify a job owned by another employer."""


@dataclass(frozen=True)
class PaginatedJobs:
    items: list[Job]
    page: int
    page_size: int
    total: int


class JobsService:
    """Use-case layer for job creation, updates, ownership checks, and search."""

    def __init__(
        self,
        *,
        job_repository: JobRepository,
        on_outbox_enqueued: Callable[[], None] | None = None,
    ) -> None:
        self._job_repository = job_repository
        self._on_outbox_enqueued = on_outbox_enqueued

    def create_job(
        self,
        *,
        employer_id: UUID,
        title: str,
        company_name: str,
        description: str,
        location: str,
        work_mode: str,
        employment_type: str,
    ) -> Job:
        job = self._job_repository.create_with_outbox(
            employer_id=employer_id,
            title=title,
            company_name=company_name,
            description=description,
            location=location,
            work_mode=work_mode,
            employment_type=employment_type,
        )
        if self._on_outbox_enqueued is not None:
            self._on_outbox_enqueued()
        return job

    def update_job(
        self,
        *,
        job_id: UUID,
        employer_id: UUID,
        updates: dict[str, Any],
    ) -> Job:
        existing = self._job_repository.get_by_id(job_id)
        if existing is None:
            raise JobNotFoundError("Job posting not found.")
        if existing.employer_id != employer_id:
            raise JobOwnershipError("You do not have permission to modify this job posting.")

        if not updates:
            return existing

        event_type = (
            EVENT_JOB_CLOSED
            if updates.get("status") == "Closed" and existing.status != "Closed"
            else EVENT_JOB_UPDATED
        )
        updated = self._job_repository.update_with_outbox(
            job_id=job_id,
            updates=updates,
            event_type=event_type,
        )
        if updated is None:
            raise JobNotFoundError("Job posting not found.")
        if self._on_outbox_enqueued is not None:
            self._on_outbox_enqueued()
        return updated

    def get_job(self, job_id: UUID, viewer: AuthenticatedUser | None = None) -> Job:
        job = self._job_repository.get_by_id(job_id)
        if job is None:
            raise JobNotFoundError("Job posting not found.")
        if job.status != "Published":
            is_owner = (
                viewer is not None
                and viewer.role == "Employer"
                and viewer.user_id == job.employer_id
            )
            if not is_owner:
                raise JobNotFoundError("Job posting not found.")
        return job

    def search_public_jobs(
        self,
        *,
        q: str | None = None,
        location: str | None = None,
        work_mode: str | None = None,
        employment_type: str | None = None,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedJobs:
        items, total = self._job_repository.search_published(
            q=q,
            location=location,
            work_mode=work_mode,
            employment_type=employment_type,
            page=page,
            page_size=page_size,
        )
        return PaginatedJobs(items=items, page=page, page_size=page_size, total=total)

    def list_employer_jobs(
        self,
        *,
        employer_id: UUID,
        page: int = 1,
        page_size: int = 10,
    ) -> PaginatedJobs:
        items, total = self._job_repository.list_by_employer(
            employer_id=employer_id,
            page=page,
            page_size=page_size,
        )
        return PaginatedJobs(items=items, page=page, page_size=page_size, total=total)
