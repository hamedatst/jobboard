"""Outbox relay: forwards committed outbox events to the broker (at-least-once)."""

import asyncio
import contextlib
import logging
from datetime import UTC

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import OutboxEvent
from app.events.envelope import EventEnvelope
from app.events.publisher import EventPublisher, EventPublishError, UnroutableEventError
from app.repositories.outbox import OutboxRepository

logger = logging.getLogger(__name__)


def to_envelope(event: OutboxEvent, *, producer: str) -> EventEnvelope:
    occurred_at = event.occurred_at
    if occurred_at.tzinfo is None:  # drivers without timezone support return naive UTC values
        occurred_at = occurred_at.replace(tzinfo=UTC)
    return EventEnvelope(
        event_id=event.event_id,
        event_type=event.event_type,
        event_version=event.event_version,
        occurred_at=occurred_at,
        producer=producer,
        data=event.payload,
    )


class OutboxRelay:
    """Polls the outbox and publishes pending events in commit order.

    A batch stops at the first failure so that events are never published out of order;
    events published before the failure are still marked as published. Because the mark is
    committed after the broker confirmation, a crash in between can re-publish an event —
    consumers therefore de-duplicate by ``event_id``.

    Besides polling every ``poll_interval`` seconds, the relay can be woken up right after a
    commit (:meth:`flush`), so that an event normally reaches the broker before the response
    to the request that caused it is sent. This narrows the window in which other services'
    read models are stale; delivery itself never depends on it.
    """

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        publisher: EventPublisher,
        *,
        producer: str,
        batch_size: int = 100,
        poll_interval: float = 1.0,
        max_backoff: float = 30.0,
        flush_timeout: float = 2.0,
    ) -> None:
        self._session_factory = session_factory
        self._publisher = publisher
        self._producer = producer
        self._batch_size = batch_size
        self._poll_interval = poll_interval
        self._max_backoff = max_backoff
        self._flush_timeout = flush_timeout
        self._running = False
        self._healthy = True  # whether the last publishing cycle succeeded (optimistic)
        self._stalled = False  # a flush timed out and the cycle in progress has not ended
        self._cycles_started = 0
        self._cycles_finished = 0
        self._wake = asyncio.Event()
        self._progress = asyncio.Condition()

    async def publish_pending(self) -> int:
        """Publish one batch; return how many events were published."""
        published = 0
        failure: EventPublishError | None = None
        async with self._session_factory() as session, session.begin():
            repository = OutboxRepository(session)
            for event in await repository.lock_unpublished(self._batch_size):
                try:
                    await self._publisher.publish(to_envelope(event, producer=self._producer))
                except EventPublishError as exc:
                    failure = exc
                    break
                repository.mark_published(event)
                published += 1
        if failure is not None:
            raise failure
        return published

    async def flush(self) -> bool:
        """Publish the events committed so far now, instead of at the next poll.

        Wakes the relay and waits (at most ``flush_timeout`` seconds) until a publishing cycle
        that started after this call has finished; returns whether it succeeded. Returns
        ``False`` at once while the relay is not running, is backing off after a failure, or
        is still busy with a cycle that an earlier flush gave up waiting for (for example
        while a publication to an unresponsive broker has not timed out yet): the events
        stay in the outbox and the regular cycles deliver them later.
        """
        if not (self._running and self._healthy) or self._stalled or self._flush_timeout <= 0:
            return False
        target = self._cycles_started + 1
        self._wake.set()
        try:
            async with asyncio.timeout(self._flush_timeout):
                async with self._progress:
                    await self._progress.wait_for(lambda: self._cycles_finished >= target)
        except TimeoutError:
            self._stalled = True  # until the current cycle ends, other flushes do not wait
            logger.warning("Outbox flush timed out; pending events will be published later")
            return False
        return self._healthy

    async def run(self) -> None:
        """Run until cancelled, backing off while the broker or database is unavailable."""
        try:
            await self._publisher.connect()
        except EventPublishError:
            logger.warning("Message broker not reachable yet; pending events will be retried")
        self._running = True
        backoff = self._poll_interval
        try:
            while True:
                published = await self._cycle()
                if not self._healthy:
                    backoff = min(backoff * 2, self._max_backoff)
                    logger.warning("Outbox relay retrying in %.1fs", backoff)
                    await asyncio.sleep(backoff)
                    continue
                backoff = self._poll_interval
                if published < self._batch_size:  # otherwise more events are probably waiting
                    await self._sleep_until_woken(self._poll_interval)
        finally:
            self._running = False

    async def _cycle(self) -> int:
        """Run one publishing cycle and record its outcome for :meth:`flush`."""
        self._wake.clear()  # a flush requested from now on needs another cycle
        self._cycles_started += 1
        published = 0
        try:
            published = await self.publish_pending()
            self._healthy = True
        except UnroutableEventError as exc:
            self._healthy = False
            logger.warning("Outbox relay waiting for a consumer queue: %s", exc)
        except Exception:
            self._healthy = False
            logger.warning("Outbox relay failed", exc_info=True)
        finally:
            self._cycles_finished += 1
            self._stalled = False
            async with self._progress:
                self._progress.notify_all()
        return published

    async def _sleep_until_woken(self, seconds: float) -> None:
        with contextlib.suppress(TimeoutError):
            async with asyncio.timeout(seconds):
                await self._wake.wait()
