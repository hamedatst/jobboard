"""Data access for the transactional outbox."""

from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import OutboxEvent
from app.events.envelope import EventEnvelope


class OutboxRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    def add(self, envelope: EventEnvelope) -> OutboxEvent:
        """Stage an event in the caller's transaction (committed with the state change)."""
        event = OutboxEvent(
            event_id=envelope.event_id,
            event_type=envelope.event_type,
            event_version=envelope.event_version,
            payload=envelope.data,
            occurred_at=envelope.occurred_at,
        )
        self._session.add(event)
        return event

    async def lock_unpublished(self, limit: int) -> Sequence[OutboxEvent]:
        """Return the oldest unpublished events, locking them against concurrent relays."""
        statement = (
            select(OutboxEvent)
            .where(OutboxEvent.published_at.is_(None))
            .order_by(OutboxEvent.id)
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
        return (await self._session.scalars(statement)).all()

    @staticmethod
    def mark_published(event: OutboxEvent) -> None:
        event.published_at = datetime.now(UTC)
