"""Job posting use cases: publishing, editing, closing, browsing, and searching."""

from typing import Protocol

from app.db.models import Job, User
from app.domain.enums import JobStatus, UserRole
from app.domain.errors import JobNotFoundError, PermissionDeniedError
from app.domain.jobs import EDITABLE_JOB_FIELDS, JobChanges, JobDraft, JobSearchCriteria
from app.domain.pagination import Page, PageRequest
from app.services.authorization import ensure_role


class JobStore(Protocol):
    def add(self, *, employer_id: int, draft: JobDraft) -> Job: ...

    def get_by_id(self, job_id: int) -> Job | None: ...

    def save(self, job: Job) -> Job: ...

    def search_published(self, criteria: JobSearchCriteria, request: PageRequest) -> Page[Job]: ...

    def list_by_employer(self, employer_id: int, request: PageRequest) -> Page[Job]: ...


class Transaction(Protocol):
    def commit(self) -> None: ...


class JobService:
    def __init__(self, jobs: JobStore, transaction: Transaction) -> None:
        self._jobs = jobs
        self._transaction = transaction

    def create_job(self, actor: User, draft: JobDraft) -> Job:
        """Publish a new job. Only employers may do this (otherwise 403)."""
        ensure_role(actor, UserRole.EMPLOYER)
        job = self._jobs.add(employer_id=actor.id, draft=draft)
        self._transaction.commit()
        return job

    def update_job(self, actor: User, job_id: int, changes: JobChanges) -> Job:
        """Edit, close, or reopen a job owned by ``actor``.

        Raises ``JobNotFoundError`` for unknown jobs and ``PermissionDeniedError`` for
        candidates and for employers who do not own the job.
        """
        ensure_role(actor, UserRole.EMPLOYER)
        job = self._jobs.get_by_id(job_id)
        if job is None:
            raise JobNotFoundError
        if job.employer_id != actor.id:
            raise PermissionDeniedError
        for field, value in changes.items():
            if field not in EDITABLE_JOB_FIELDS:
                raise ValueError(f"{field} is not editable")
            setattr(job, field, value)
        job = self._jobs.save(job)
        self._transaction.commit()
        return job

    def get_job(self, job_id: int, viewer: User | None) -> Job:
        """Job details. Published jobs are public; a closed job is visible only to its owner.

        Everyone else, including guests, gets ``JobNotFoundError`` (HTTP 404) for a closed job.
        """
        job = self._jobs.get_by_id(job_id)
        if job is None:
            raise JobNotFoundError
        is_owner = viewer is not None and viewer.id == job.employer_id
        if job.status is not JobStatus.PUBLISHED and not is_owner:
            raise JobNotFoundError
        return job

    def search_jobs(self, criteria: JobSearchCriteria, request: PageRequest) -> Page[Job]:
        """Published jobs matching all given filters, newest first."""
        return self._jobs.search_published(criteria, request)

    def list_employer_jobs(self, actor: User, request: PageRequest) -> Page[Job]:
        """All jobs of the employer, published and closed, newest first."""
        ensure_role(actor, UserRole.EMPLOYER)
        return self._jobs.list_by_employer(actor.id, request)
