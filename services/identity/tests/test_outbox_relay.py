import asyncio
import contextlib
from collections.abc import AsyncIterator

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
        self.connected = asyncio.Event()
        self.connect_attempts = 0
        self.publish_attempts = 0

    async def connect(self) -> None:
        self.connect_attempts += 1
        self.connected.set()
        if self.failures_left > 0:
            raise EventPublishError("broker unavailable")

    async def publish(self, envelope: EventEnvelope) -> None:
        self.publish_attempts += 1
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


class BlockingPublisher(RecordingPublisher):
    """Holds every publication until ``release`` is set."""

    def __init__(self) -> None:
        super().__init__()
        self.release = asyncio.Event()

    async def publish(self, envelope: EventEnvelope) -> None:
        await self.release.wait()
        await super().publish(envelope)


@contextlib.asynccontextmanager
async def running(relay: OutboxRelay) -> AsyncIterator[None]:
    task = asyncio.create_task(relay.run())
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


async def wait_until_ready(relay: OutboxRelay, publisher: RecordingPublisher) -> None:
    """Wait until the relay runs and has completed a successful cycle."""
    async with asyncio.timeout(5):
        await publisher.connected.wait()
        assert await relay.flush() is True


async def test_flush_publishes_new_events_without_waiting_for_the_next_poll(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    publisher = RecordingPublisher()
    relay = OutboxRelay(session_factory, publisher, producer="identity", poll_interval=60)

    async with running(relay):
        await wait_until_ready(relay, publisher)
        staged = await stage(session_factory, "user.registered")
        async with asyncio.timeout(5):  # far below the 60 s poll interval
            assert await relay.flush() is True

        assert publisher.published == staged
        assert await unpublished_count(session_factory) == 0


async def test_flush_returns_at_once_when_the_relay_is_not_running(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await stage(session_factory, "user.registered")
    publisher = RecordingPublisher()
    relay = OutboxRelay(session_factory, publisher, producer="identity", flush_timeout=30)

    async with asyncio.timeout(1):
        assert await relay.flush() is False
    assert publisher.published == []


async def test_flush_does_not_wait_or_retry_while_the_relay_backs_off(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    publisher = RecordingPublisher()
    relay = OutboxRelay(
        session_factory, publisher, producer="identity", poll_interval=5, flush_timeout=30
    )

    async with running(relay):
        await wait_until_ready(relay, publisher)
        publisher.failures_left = 1_000  # the broker becomes unavailable
        await stage(session_factory, "user.registered")
        assert await relay.flush() is False  # the cycle it triggered failed
        attempts = publisher.publish_attempts

        async with asyncio.timeout(1):
            assert await relay.flush() is False  # answered at once, without a new attempt
        assert publisher.publish_attempts == attempts

    assert publisher.published == []
    assert await unpublished_count(session_factory) == 1  # kept for the regular retries


async def test_flush_gives_up_after_its_timeout_and_the_event_is_published_later(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    publisher = BlockingPublisher()
    relay = OutboxRelay(
        session_factory, publisher, producer="identity", poll_interval=60, flush_timeout=0.4
    )

    async with running(relay):
        await wait_until_ready(relay, publisher)
        staged = await stage(session_factory, "user.registered")
        assert await relay.flush() is False  # the publication is still blocked
        async with asyncio.timeout(0.2):  # less than the flush timeout
            assert await relay.flush() is False  # the stuck cycle is not waited for again

        publisher.release.set()
        async with asyncio.timeout(5):
            await publisher.first_success.wait()
        await asyncio.sleep(0.1)  # let the released cycle finish

        async with asyncio.timeout(5):
            assert await relay.flush() is True  # flushes wait again once the cycle has ended

    assert publisher.published == staged
