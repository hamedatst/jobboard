"""The job use cases hand their events to the relay right after committing them."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import OutboxEvent
from app.domain import EmploymentType, JobFields, JobStatus, Role, WorkMode
from app.security.tokens import Principal
from app.services.jobs import JobService

EMPLOYER = Principal(user_id=7, role=Role.EMPLOYER)
FIELDS = JobFields(
    title="Backend Engineer",
    company_name="Acme",
    description="Build and run the services behind our recruitment platform.",
    location="Venice",
    work_mode=WorkMode.HYBRID,
    employment_type=EmploymentType.FULL_TIME,
)


class RecordingFlusher:
    """Records, at each flush, how many events another session can already see."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory
        self.visible_events: list[int] = []

    async def flush(self) -> bool:
        async with self._session_factory() as session:
            count = await session.scalar(select(func.count()).select_from(OutboxEvent))
        self.visible_events.append(count or 0)
        return True


async def test_changes_are_flushed_after_commit_and_no_ops_are_not(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    flusher = RecordingFlusher(session_factory)
    async with session_factory() as session:
        jobs = JobService(session, producer="jobs", flusher=flusher)

        job = await jobs.create(EMPLOYER, FIELDS)
        await jobs.update(EMPLOYER, job.id, {"title": FIELDS.title})  # no change, no event
        await jobs.update(EMPLOYER, job.id, {"status": JobStatus.CLOSED})

    # One flush per event, each after its event was committed (visible to other sessions).
    assert flusher.visible_events == [1, 2]


async def test_the_service_works_without_a_relay(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        job = await JobService(session, producer="jobs").create(EMPLOYER, FIELDS)

    assert job.status == JobStatus.PUBLISHED.value
