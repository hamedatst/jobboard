"""Tracks the event deliveries the consumer is handling, so that requests can wait for them."""

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator

logger = logging.getLogger(__name__)


class DeliveryTracker:
    """Knows which received deliveries have not been handled yet.

    The read models are updated asynchronously, so a request can arrive while the event it
    depends on (for example ``job.closed`` for a job that was closed a moment ago) has been
    received but not applied yet. :meth:`catch_up` lets the request wait, for a bounded time,
    until every delivery received before it has been handled.
    """

    def __init__(self, *, timeout: float) -> None:
        self._timeout = timeout
        self._received = 0
        self._pending: set[int] = set()
        self._changed = asyncio.Condition()

    @contextlib.asynccontextmanager
    async def track(self) -> AsyncIterator[None]:
        """Mark one delivery as in progress for the duration of the block."""
        self._received += 1
        sequence = self._received
        self._pending.add(sequence)
        try:
            yield
        finally:
            self._pending.discard(sequence)
            async with self._changed:
                self._changed.notify_all()

    async def catch_up(self) -> bool:
        """Wait until the deliveries received so far are handled; ``False`` on timeout."""
        horizon = self._received

        def handled() -> bool:
            return all(sequence > horizon for sequence in self._pending)

        if handled():
            return True
        try:
            async with asyncio.timeout(self._timeout):
                async with self._changed:
                    await self._changed.wait_for(handled)
        except TimeoutError:
            logger.warning("Read models still catching up after %.1fs; continuing", self._timeout)
            return False
        return True
