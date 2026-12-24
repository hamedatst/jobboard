"""Job use cases: creation, editing and closing, employer listing, public browsing and search.

Permissions are enforced here: only employers manage jobs, and only the owner of a job may
change it. Every change is recorded with its event in the same transaction (outbox); after
the commit the event is handed to the relay so that it normally reaches the broker before
the response is sent.
"""

from collections.abc import Callable, Mapping
from datetime import datetime
from typing import Any, Protocol

from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import utc_now
from app.db.models import Job
from app.domain import JobFields, JobFilters, JobStatus, Page, PageRequest, Role
from app.events.catalog import JOB_CLOSED, JOB_CREATED, JOB_UPDATED, job_event
from app.repositories.jobs import JobRepository
from app.repositories.outbox import OutboxRepository
from app.security.tokens import Principal

EDITABLE_FIELDS = frozenset(
    {"title", "company_name", "description", "location", "work_mode", "employment_type", "status"}
)


class JobNotFoundError(Exception):
    """The job does not exist, or is closed and the caller is not its owner."""


class EmployerRequiredError(Exception):
    """Only employer accounts may manage jobs."""


class NotJobOwnerError(Exception):
    """The job belongs to another employer."""


class EventFlusher(Protocol):
    """Publishes committed outbox events without waiting for the next poll (the outbox relay)."""

    async def flush(self) -> bool: ...


class JobService:
    def __init__(
        self,
        session: AsyncSession,
        *,
        producer: str,
        clock: Callable[[], datetime] = utc_now,
        flusher: EventFlusher | None = None,
    ) -> None:
        self._session = session
        self._jobs = JobRepository(session)
        self._outbox = OutboxRepository(session)
        self._producer = producer
        self._clock = clock
        self._flusher = flusher

    async def create(self, actor: Principal, fields: JobFields) -> Job:
        """Publish a new job owned by ``actor`` (new jobs are always published)."""
        _require_employer(actor)
        now = self._clock()
        async with self._session.begin():
            job = await self._jobs.add(
                Job(
                    employer_id=actor.user_id,
                    title=fields.title,
                    company_name=fields.company_name,
                    description=fields.description,
                    location=fields.location,
                    work_mode=fields.work_mode.value,
                    employment_type=fields.employment_type.value,
                    status=JobStatus.PUBLISHED.value,
                    version=1,
                    created_at=now,
                    updated_at=now,
                )
            )
            self._outbox.add(job_event(JOB_CREATED, job, producer=self._producer))
        await self._publish_promptly()
        return job

    async def update(self, actor: Principal, job_id: int, changes: Mapping[str, Any]) -> Job:
        """Apply a partial update (including ``status``) to a job owned by ``actor``.

        Unchanged values are ignored; a request that changes nothing emits no event. Closing
        emits ``job.closed``, every other change ``job.updated``.
        """
        _require_employer(actor)
        unknown = set(changes) - EDITABLE_FIELDS
        if unknown:
            raise ValueError(f"Not editable: {sorted(unknown)}")
        async with self._session.begin():
            # The row lock serialises concurrent edits, so versions increase without gaps.
            job = await self._jobs.get(job_id, for_update=True)
            if job is None:
                raise JobNotFoundError
            if job.employer_id != actor.user_id:
                raise NotJobOwnerError
            effective = {
                name: _stored(value)
                for name, value in changes.items()
                if getattr(job, name) != _stored(value)
            }
            if not effective:
                return job
            closing = effective.get("status") == JobStatus.CLOSED.value
            for name, value in effective.items():
                setattr(job, name, value)
            job.version += 1
            job.updated_at = self._clock()
            event_type = JOB_CLOSED if closing else JOB_UPDATED
            self._outbox.add(job_event(event_type, job, producer=self._producer))
        await self._publish_promptly()
        return job

    async def get_visible(self, job_id: int, viewer: Principal | None) -> Job:
        """A published job, or a closed job when ``viewer`` owns it."""
        job = await self._jobs.get(job_id)
        if job is None:
            raise JobNotFoundError
        if job.status == JobStatus.PUBLISHED.value or _owns(viewer, job):
            return job
        raise JobNotFoundError

    async def search(self, filters: JobFilters, page: PageRequest) -> Page[Job]:
        return await self._jobs.search_published(filters, page)

    async def list_own(self, actor: Principal, page: PageRequest) -> Page[Job]:
        _require_employer(actor)
        return await self._jobs.list_by_employer(actor.user_id, page)

    async def _publish_promptly(self) -> None:
        """Best effort: if the relay cannot publish now, it retries on its own later."""
        if self._flusher is not None:
            await self._flusher.flush()


def _require_employer(actor: Principal) -> None:
    if actor.role is not Role.EMPLOYER:
        raise EmployerRequiredError


def _owns(viewer: Principal | None, job: Job) -> bool:
    return viewer is not None and viewer.role is Role.EMPLOYER and viewer.user_id == job.employer_id


def _stored(value: Any) -> Any:
    """Enum members are stored by value."""
    return getattr(value, "value", value)
