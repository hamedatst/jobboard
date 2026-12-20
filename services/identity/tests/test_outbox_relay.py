import asyncio

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import OutboxEvent
from app.events.envelope import EventEnvelope
from app.events.publisher import EventPublishError
from app.events.relay import OutboxRelay
from app.repositories.outbox import OutboxRepository


class RecordingPublisher:
    def __init__(self, failures: int = 0, fail_types: set[str] | None = None) -> None:
        self.failures_left = failures
        self.fail_types = fail_types or set()
        self.published: list[EventEnvelope] = []
        self.first_success = asyncio.Event()
        self.connect_attempts = 0

    async def connect(self) -> None:
        self.connect_attempts += 1
        if self.failures_left > 0:
            raise EventPublishError("broker unavailable")

    async def publish(self, envelope: EventEnvelope) -> None:
        if self.failures_left > 0 or envelope.event_type in self.fail_types:
            self.failures_left = max(0, self.failures_left - 1)
            raise EventPublishError("broker unavailable")
        self.published.append(envelope)
        self.first_success.set()


async def stage(
    session_factory: async_sessionmaker[AsyncSession], *event_types: str
) -> list[EventEnvelope]:
    envelopes = [
        EventEnvelope.new(event_type, {"sequence": index}, producer="identity")
        for index, event_type in enumerate(event_types)
    ]
    async with session_factory() as session, session.begin():
        repository = OutboxRepository(session)
        for envelope in envelopes:
            repository.add(envelope)
    return envelopes


async def unpublished_count(session_factory: async_sessionmaker[AsyncSession]) -> int:
    async with session_factory() as session:
        rows = await session.scalars(select(OutboxEvent).where(OutboxEvent.published_at.is_(None)))
        return len(rows.all())


async def test_relay_publishes_events_in_commit_order_and_marks_them(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    staged = await stage(session_factory, "user.registered", "user.registered")
    publisher = RecordingPublisher()
    relay = OutboxRelay(session_factory, publisher, producer="identity")

    assert await relay.publish_pending() == 2
    assert publisher.published == staged
    assert await unpublished_count(session_factory) == 0

    # Already-published events are not sent again.
    assert await relay.publish_pending() == 0
    assert len(publisher.published) == 2


async def test_relay_stops_at_first_failure_and_resumes_in_order(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    staged = await stage(session_factory, "first.ok", "second.fails", "third.ok")
    publisher = RecordingPublisher(fail_types={"second.fails"})
    relay = OutboxRelay(session_factory, publisher, producer="identity")

    with pytest.raises(EventPublishError):
        await relay.publish_pending()
    assert publisher.published == staged[:1]
    assert await unpublished_count(session_factory) == 2

    publisher.fail_types.clear()
    assert await relay.publish_pending() == 2
    assert publisher.published == staged


async def test_relay_loop_retries_after_broker_failures(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    staged = await stage(session_factory, "user.registered")
    publisher = RecordingPublisher(failures=2)
    relay = OutboxRelay(
        session_factory, publisher, producer="identity", poll_interval=0.01, max_backoff=0.02
    )

    task = asyncio.create_task(relay.run())
    try:
        async with asyncio.timeout(5):
            await publisher.first_success.wait()
    finally:
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    assert publisher.published == staged
    assert publisher.connect_attempts == 1  # connects eagerly; a failed attempt is not fatal
