"""Outbox relay: forwards committed outbox events to the broker (at-least-once)."""

import asyncio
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
    ) -> None:
        self._session_factory = session_factory
        self._publisher = publisher
        self._producer = producer
        self._batch_size = batch_size
        self._poll_interval = poll_interval
        self._max_backoff = max_backoff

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

    async def run(self) -> None:
        """Run until cancelled, backing off while the broker or database is unavailable."""
        try:
            await self._publisher.connect()
        except EventPublishError:
            logger.warning("Message broker not reachable yet; pending events will be retried")
        delay = self._poll_interval
        while True:
            try:
                published = await self.publish_pending()
            except UnroutableEventError as exc:
                delay = min(delay * 2, self._max_backoff)
                logger.warning("Outbox relay waiting for a consumer queue: %s (%.1fs)", exc, delay)
            except Exception:
                delay = min(delay * 2, self._max_backoff)
                logger.warning("Outbox relay failed; retrying in %.1fs", delay, exc_info=True)
            else:
                delay = self._poll_interval
                if published == self._batch_size:
                    continue  # more events are probably waiting
            await asyncio.sleep(delay)
