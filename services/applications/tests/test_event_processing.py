import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import JobSnapshot, ProcessedEvent, UserSnapshot
from app.events.contracts import InvalidEventPayloadError
from app.events.envelope import EventEnvelope
from app.events.handlers import build_handlers
from app.events.processor import EventProcessor, ProcessingOutcome

BASE_TIME = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)


def job_event(
    event_type: str, *, version: int, status: str = "Published", title: str = "QA Engineer"
) -> EventEnvelope:
    return EventEnvelope.new(
        event_type,
        {
            "job_id": 42,
            "employer_id": 7,
            "title": title,
            "company_name": "Acme",
            "status": status,
            "version": version,
            "updated_at": (BASE_TIME + timedelta(minutes=version)).isoformat(),
        },
        producer="jobs",
    )


def user_event(**overrides: Any) -> EventEnvelope:
    data = {"user_id": 5, "email": "candidate@example.com", "role": "Candidate"} | overrides
    return EventEnvelope.new("user.registered", data, producer="identity")


@pytest.fixture
def processor(session_factory: async_sessionmaker[AsyncSession]) -> EventProcessor:
    return EventProcessor(session_factory, build_handlers())


async def load_job(session_factory: async_sessionmaker[AsyncSession]) -> JobSnapshot:
    async with session_factory() as session:
        snapshot = await session.get(JobSnapshot, 42)
        assert snapshot is not None
        return snapshot


async def count(session_factory: async_sessionmaker[AsyncSession], model: type[Any]) -> int:
    async with session_factory() as session:
        return int(await session.scalar(select(func.count()).select_from(model)) or 0)


async def test_job_created_event_creates_the_job_read_model(
    processor: EventProcessor, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    outcome = await processor.process(job_event("job.created", version=1))

    snapshot = await load_job(session_factory)
    assert outcome is ProcessingOutcome.APPLIED
    assert (snapshot.employer_id, snapshot.title, snapshot.status) == (
        7,
        "QA Engineer",
        "Published",
    )


async def test_duplicate_delivery_is_applied_only_once(
    processor: EventProcessor, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    event = user_event()

    first = await processor.process(event)
    second = await processor.process(event)

    assert (first, second) == (ProcessingOutcome.APPLIED, ProcessingOutcome.DUPLICATE)
    assert await count(session_factory, UserSnapshot) == 1
    assert await count(session_factory, ProcessedEvent) == 1


async def test_job_closed_event_updates_status(
    processor: EventProcessor, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await processor.process(job_event("job.created", version=1))
    await processor.process(job_event("job.closed", version=2, status="Closed"))

    assert (await load_job(session_factory)).status == "Closed"


async def test_stale_job_event_does_not_overwrite_newer_state(
    processor: EventProcessor, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await processor.process(job_event("job.created", version=1))
    await processor.process(job_event("job.updated", version=3, title="Senior QA Engineer"))
    # A delayed event carrying an older version arrives last.
    outcome = await processor.process(job_event("job.updated", version=2, title="Old title"))

    snapshot = await load_job(session_factory)
    assert outcome is ProcessingOutcome.APPLIED  # consumed, but it changes nothing
    assert (snapshot.title, snapshot.version) == ("Senior QA Engineer", 3)


async def test_unknown_event_types_are_acknowledged_without_effect(
    processor: EventProcessor, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    envelope = EventEnvelope.new("job.archived", {"job_id": 42}, producer="jobs")

    assert await processor.process(envelope) is ProcessingOutcome.IGNORED
    assert await count(session_factory, JobSnapshot) == 0


async def test_invalid_payload_is_rejected_and_leaves_no_trace(
    processor: EventProcessor, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    with pytest.raises(InvalidEventPayloadError):
        await processor.process(user_event(role="Administrator"))

    assert await count(session_factory, UserSnapshot) == 0
    assert await count(session_factory, ProcessedEvent) == 0


async def test_failed_handler_rolls_back_so_the_event_can_be_retried(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    calls = 0

    async def flaky_handler(session: AsyncSession, envelope: EventEnvelope) -> None:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise ConnectionError("database went away")

    processor = EventProcessor(session_factory, {"user.registered": flaky_handler})
    event = user_event()

    with pytest.raises(ConnectionError):
        await processor.process(event)
    assert await processor.process(event) is ProcessingOutcome.APPLIED
    assert calls == 2


def test_event_ids_are_unique() -> None:
    assert user_event().event_id != user_event().event_id
    assert isinstance(user_event().event_id, uuid.UUID)
