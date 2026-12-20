"""Idempotent, transactional processing of consumed events."""

import logging
from collections.abc import Awaitable, Callable, Mapping
from enum import StrEnum

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.events.envelope import EventEnvelope
from app.repositories.inbox import InboxRepository

logger = logging.getLogger(__name__)

EventHandler = Callable[[AsyncSession, EventEnvelope], Awaitable[None]]


class ProcessingOutcome(StrEnum):
    APPLIED = "applied"
    DUPLICATE = "duplicate"
    IGNORED = "ignored"


class EventProcessor:
    """Applies each event at most once.

    The handler's changes and the inbox record are committed in the same transaction, so a
    failure leaves no partial effect and a re-delivered event is recognised as a duplicate.
    """

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        handlers: Mapping[str, EventHandler],
    ) -> None:
        self._session_factory = session_factory
        self._handlers = handlers

    async def process(self, envelope: EventEnvelope) -> ProcessingOutcome:
        async with self._session_factory() as session, session.begin():
            inbox = InboxRepository(session)
            if await inbox.contains(envelope.event_id):
                return ProcessingOutcome.DUPLICATE

            handler = self._handlers.get(envelope.event_type)
            if handler is None:
                logger.info("No handler for event type %s; ignoring", envelope.event_type)
            else:
                await handler(session, envelope)
            inbox.record(envelope.event_id, envelope.event_type)
            return ProcessingOutcome.APPLIED if handler else ProcessingOutcome.IGNORED
