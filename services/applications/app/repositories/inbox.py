"""Data access for the processed-event inbox."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ProcessedEvent


class InboxRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def contains(self, event_id: uuid.UUID) -> bool:
        return await self._session.get(ProcessedEvent, event_id) is not None

    def record(self, event_id: uuid.UUID, event_type: str) -> None:
        """Stage the event id; a concurrent duplicate fails on the primary key at commit."""
        self._session.add(ProcessedEvent(event_id=event_id, event_type=event_type))
