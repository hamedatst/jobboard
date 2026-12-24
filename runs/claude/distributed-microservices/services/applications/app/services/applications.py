"""Application use cases: submission, candidate tracking, applicant listing and status updates.

Permissions are enforced here: only candidates apply and track their own applications, and
only the employer who owns a job (according to the job read model) sees and reviews its
applications. Applications are never removed, so they remain stored when a job is closed.
"""

from collections.abc import Callable
from datetime import datetime
from typing import Protocol

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import utc_now
from app.db.models import Application, JobSnapshot
from app.domain import (
    ApplicationStatus,
    ApplicationSubmission,
    JobStatus,
    Page,
    PageRequest,
    Role,
)
from app.repositories.applications import (
    ApplicationRepository,
    ApplicationWithCandidate,
    ApplicationWithJob,
)
from app.repositories.read_models import JobSnapshotRepository
from app.security.tokens import Principal


class CandidateRequiredError(Exception):
    """Only candidate accounts apply for jobs and track applications."""


class EmployerRequiredError(Exception):
    """Only employer accounts review applications."""


class NotJobOwnerError(Exception):
    """The job (and therefore the application) belongs to another employer."""


class JobNotFoundError(Exception):
    """No such job is known to this service."""


class ApplicationNotFoundError(Exception):
    """No such application."""


class DuplicateApplicationError(Exception):
    """The candidate has already applied for this job."""


class JobClosedError(Exception):
    """The job is closed and no longer accepts applications."""


class ReadModelSync(Protocol):
    """Waits until the events already received have been applied to the read models."""

    async def catch_up(self) -> bool: ...


class ApplicationService:
    def __init__(
        self,
        session: AsyncSession,
        *,
        clock: Callable[[], datetime] = utc_now,
        read_models: ReadModelSync | None = None,
    ) -> None:
        self._session = session
        self._applications = ApplicationRepository(session)
        self._jobs = JobSnapshotRepository(session)
        self._clock = clock
        self._read_models = read_models

    async def submit(
        self, actor: Principal, job_id: int, submission: ApplicationSubmission
    ) -> Application:
        """Apply for a published job; a candidate may apply only once per job."""
        _require(actor, Role.CANDIDATE, CandidateRequiredError)
        await self._catch_up()
        try:
            async with self._session.begin():
                # FOR SHARE: a concurrent job.closed waits for this transaction (and vice versa),
                # so an application is accepted only while the job is published.
                job = await self._jobs.get(job_id, for_share=True)
                if job is None:
                    raise JobNotFoundError
                if await self._applications.exists(job_id, actor.user_id):
                    raise DuplicateApplicationError
                if job.status != JobStatus.PUBLISHED.value:
                    raise JobClosedError
                now = self._clock()
                application = await self._applications.add(
                    Application(
                        job_id=job_id,
                        candidate_id=actor.user_id,
                        cover_letter=submission.cover_letter,
                        resume_url=submission.resume_url,
                        status=ApplicationStatus.SUBMITTED.value,
                        created_at=now,
                        updated_at=now,
                    )
                )
        except IntegrityError as exc:
            # A concurrent request by the same candidate passed the check first; the unique
            # (job_id, candidate_id) constraint rejected this one.
            if await self._applications.exists(job_id, actor.user_id):
                raise DuplicateApplicationError from exc
            raise
        return application

    async def list_own(
        self, actor: Principal, page: PageRequest, *, job_id: int | None = None
    ) -> Page[ApplicationWithJob]:
        """The caller's applications (optionally only the one for ``job_id``), newest first."""
        _require(actor, Role.CANDIDATE, CandidateRequiredError)
        await self._catch_up()
        return await self._applications.list_for_candidate(actor.user_id, page, job_id=job_id)

    async def list_for_job(
        self, actor: Principal, job_id: int, page: PageRequest
    ) -> Page[ApplicationWithCandidate]:
        """The applications to a job owned by the caller, newest first."""
        _require(actor, Role.EMPLOYER, EmployerRequiredError)
        await self._catch_up()
        await self._owned_job(actor, job_id)
        return await self._applications.list_for_job(job_id, page)

    async def update_status(
        self, actor: Principal, application_id: int, status: ApplicationStatus
    ) -> Application:
        """Set the status of an application to a job owned by the caller."""
        _require(actor, Role.EMPLOYER, EmployerRequiredError)
        await self._catch_up()
        async with self._session.begin():
            application = await self._applications.get(application_id, for_update=True)
            if application is None:
                raise ApplicationNotFoundError
            await self._owned_job(actor, application.job_id)
            if application.status != status.value:
                application.status = status.value
                application.updated_at = self._clock()
        return application

    async def _owned_job(self, actor: Principal, job_id: int) -> JobSnapshot:
        job = await self._jobs.get(job_id)
        if job is None:
            raise JobNotFoundError
        if job.employer_id != actor.user_id:
            raise NotJobOwnerError
        return job

    async def _catch_up(self) -> None:
        """Best effort: let events received just before this request reach the read models."""
        if self._read_models is not None:
            await self._read_models.catch_up()


def _require(actor: Principal, role: Role, error: type[Exception]) -> None:
    if actor.role is not role:
        raise error
