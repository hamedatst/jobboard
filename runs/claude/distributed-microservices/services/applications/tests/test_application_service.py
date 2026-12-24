"""Use-case rules that need more control than HTTP tests give: races and replication lag."""

import asyncio
from datetime import UTC, datetime

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Application
from app.domain import ApplicationSubmission, JobSnapshotData, JobStatus, Role
from app.events.progress import DeliveryTracker
from app.repositories.applications import ApplicationRepository
from app.security.tokens import Principal
from app.services.applications import (
    ApplicationService,
    DuplicateApplicationError,
    JobClosedError,
)
from app.services.read_models import ReadModelService

CANDIDATE = Principal(user_id=11, role=Role.CANDIDATE)
SUBMISSION = ApplicationSubmission(cover_letter="I would love to join your team.")
JOB_ID = 100


def job(status: JobStatus, version: int) -> JobSnapshotData:
    return JobSnapshotData(
        job_id=JOB_ID,
        employer_id=21,
        title="Backend Engineer",
        company_name="Acme",
        status=status,
        version=version,
        source_updated_at=datetime(2026, 12, 1, 9, version, tzinfo=UTC),
    )


async def replicate(
    session_factory: async_sessionmaker[AsyncSession], data: JobSnapshotData
) -> None:
    async with session_factory() as session, session.begin():
        await ReadModelService(session).apply_job_change(data)


async def application_count(session_factory: async_sessionmaker[AsyncSession]) -> int:
    async with session_factory() as session:
        return int(await session.scalar(select(func.count()).select_from(Application)) or 0)


async def test_a_concurrent_duplicate_is_rejected_by_the_unique_constraint(
    session_factory: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    await replicate(session_factory, job(JobStatus.PUBLISHED, 1))
    async with session_factory() as session:
        await ApplicationService(session).submit(CANDIDATE, JOB_ID, SUBMISSION)

    # Simulate a concurrent request that passed the duplicate check before the first commit.
    real_exists = ApplicationRepository.exists
    checks = 0

    async def stale_exists(self: ApplicationRepository, job_id: int, candidate_id: int) -> bool:
        nonlocal checks
        checks += 1
        return False if checks == 1 else await real_exists(self, job_id, candidate_id)

    monkeypatch.setattr(ApplicationRepository, "exists", stale_exists)
    async with session_factory() as session:
        with pytest.raises(DuplicateApplicationError):
            await ApplicationService(session).submit(CANDIDATE, JOB_ID, SUBMISSION)

    assert await application_count(session_factory) == 1


async def test_submission_waits_for_a_job_closure_that_is_being_applied(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """A job.closed delivery received just before the request is applied before the check."""
    await replicate(session_factory, job(JobStatus.PUBLISHED, 1))
    tracker = DeliveryTracker(timeout=5)
    received = asyncio.Event()
    release = asyncio.Event()

    async def deliver_closure() -> None:
        async with tracker.track():
            received.set()
            await release.wait()
            await replicate(session_factory, job(JobStatus.CLOSED, 2))

    delivery = asyncio.create_task(deliver_closure())
    await received.wait()
    async with session_factory() as session:
        service = ApplicationService(session, read_models=tracker)
        submission = asyncio.create_task(service.submit(CANDIDATE, JOB_ID, SUBMISSION))
        await asyncio.sleep(0.05)
        assert not submission.done()  # waiting for the delivery in progress

        release.set()
        with pytest.raises(JobClosedError):
            await submission
    await delivery

    assert await application_count(session_factory) == 0


async def test_submission_proceeds_when_the_read_models_do_not_catch_up_in_time(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await replicate(session_factory, job(JobStatus.PUBLISHED, 1))
    tracker = DeliveryTracker(timeout=0.05)
    release = asyncio.Event()

    async def stuck_delivery() -> None:
        async with tracker.track():
            await release.wait()

    delivery = asyncio.create_task(stuck_delivery())
    await asyncio.sleep(0)
    async with session_factory() as session:
        application = await ApplicationService(session, read_models=tracker).submit(
            CANDIDATE, JOB_ID, SUBMISSION
        )
    release.set()
    await delivery

    assert application.status == "Submitted"
