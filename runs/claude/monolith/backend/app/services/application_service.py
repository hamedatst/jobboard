"""Application use cases: submitting, tracking, reviewing, and updating statuses."""

from typing import Protocol

from app.db.models import Application, Job, User
from app.domain.applications import ApplicationDraft, CandidateApplication, JobApplicant
from app.domain.enums import ApplicationStatus, JobStatus, UserRole
from app.domain.errors import (
    ApplicationAlreadyExistsError,
    ApplicationNotFoundError,
    JobClosedError,
    JobNotFoundError,
    PermissionDeniedError,
)
from app.domain.pagination import Page, PageRequest
from app.services.authorization import ensure_role


class ApplicationStore(Protocol):
    def add(self, *, job_id: int, candidate_id: int, draft: ApplicationDraft) -> Application: ...

    def exists(self, *, job_id: int, candidate_id: int) -> bool: ...

    def get_by_id(self, application_id: int) -> Application | None: ...

    def save(self, application: Application) -> Application: ...

    def list_for_candidate(
        self, candidate_id: int, request: PageRequest
    ) -> Page[CandidateApplication]: ...

    def list_for_job(self, job_id: int, request: PageRequest) -> Page[JobApplicant]: ...


class JobLookup(Protocol):
    def get_by_id(self, job_id: int) -> Job | None: ...


class Transaction(Protocol):
    def commit(self) -> None: ...


class ApplicationService:
    def __init__(
        self, applications: ApplicationStore, jobs: JobLookup, transaction: Transaction
    ) -> None:
        self._applications = applications
        self._jobs = jobs
        self._transaction = transaction

    def submit(self, actor: User, job_id: int, draft: ApplicationDraft) -> Application:
        """Apply for a published job. Only candidates may apply, once per job.

        Raises ``PermissionDeniedError`` (403) for employers, ``JobNotFoundError`` (404),
        ``JobClosedError`` (409), and ``ApplicationAlreadyExistsError`` (409).
        """
        ensure_role(actor, UserRole.CANDIDATE)
        job = self._jobs.get_by_id(job_id)
        if job is None:
            raise JobNotFoundError
        if job.status is not JobStatus.PUBLISHED:
            raise JobClosedError
        if self._applications.exists(job_id=job_id, candidate_id=actor.id):
            raise ApplicationAlreadyExistsError
        application = self._applications.add(job_id=job_id, candidate_id=actor.id, draft=draft)
        self._transaction.commit()
        return application

    def list_candidate_applications(
        self, actor: User, request: PageRequest
    ) -> Page[CandidateApplication]:
        """The candidate's own applications, newest first, including those for closed jobs."""
        ensure_role(actor, UserRole.CANDIDATE)
        return self._applications.list_for_candidate(actor.id, request)

    def list_job_applicants(
        self, actor: User, job_id: int, request: PageRequest
    ) -> Page[JobApplicant]:
        """Applications for a job owned by ``actor``, newest first, also when it is closed."""
        self._owned_job(actor, job_id)
        return self._applications.list_for_job(job_id, request)

    def update_status(
        self, actor: User, application_id: int, status: ApplicationStatus
    ) -> Application:
        """Set the status of an application to a job owned by ``actor``.

        Raises ``PermissionDeniedError`` (403) for candidates and other employers and
        ``ApplicationNotFoundError`` (404) for unknown applications.
        """
        ensure_role(actor, UserRole.EMPLOYER)
        application = self._applications.get_by_id(application_id)
        if application is None:
            raise ApplicationNotFoundError
        job = self._jobs.get_by_id(application.job_id)
        if job is None or job.employer_id != actor.id:
            raise PermissionDeniedError
        application.status = status
        application = self._applications.save(application)
        self._transaction.commit()
        return application

    def _owned_job(self, actor: User, job_id: int) -> Job:
        ensure_role(actor, UserRole.EMPLOYER)
        job = self._jobs.get_by_id(job_id)
        if job is None:
            raise JobNotFoundError
        if job.employer_id != actor.id:
            raise PermissionDeniedError
        return job
