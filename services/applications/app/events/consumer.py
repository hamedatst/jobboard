"""RabbitMQ consumer for the events this service subscribes to."""

import asyncio
import contextlib
import logging
from typing import Protocol

from aio_pika.abc import AbstractIncomingMessage
from pydantic import ValidationError

from app.events.broker import (
    BrokerConnectionSettings,
    ConsumerTopology,
    connect,
    declare_consumer_topology,
)
from app.events.contracts import InvalidEventPayloadError
from app.events.envelope import EventEnvelope
from app.events.processor import ProcessingOutcome
from app.events.progress import DeliveryTracker

logger = logging.getLogger(__name__)


class Processor(Protocol):
    async def process(self, envelope: EventEnvelope) -> ProcessingOutcome: ...


class RabbitMQEventConsumer:
    """Consumes with manual acknowledgements (at-least-once delivery).

    * processed (or duplicate) messages are acknowledged;
    * malformed messages or invalid payloads are rejected to the dead-letter queue;
    * transient failures (for example, the database being unavailable) are negatively
      acknowledged after a delay and re-delivered, so no event is lost during an outage.

    Deliveries are applied one at a time, in the order they arrive (the client library runs
    each delivery as its own task): events about the same job therefore do not race each
    other, for example both inserting the job's snapshot. Deliveries waiting or being
    processed are reported to the optional :class:`DeliveryTracker`; a failed delivery
    waiting for its redelivery is not.
    """

    def __init__(
        self,
        settings: BrokerConnectionSettings,
        topology: ConsumerTopology,
        processor: Processor,
        *,
        prefetch_count: int = 10,
        retry_delay: float = 5.0,
        reconnect_delay: float = 5.0,
        tracker: DeliveryTracker | None = None,
    ) -> None:
        self._settings = settings
        self._topology = topology
        self._processor = processor
        self._prefetch_count = prefetch_count
        self._retry_delay = retry_delay
        self._reconnect_delay = reconnect_delay
        self._tracker = tracker
        self._processing = asyncio.Lock()  # FIFO: deliveries are applied in arrival order

    async def handle_message(self, message: AbstractIncomingMessage) -> None:
        try:
            envelope = EventEnvelope.model_validate_json(message.body)
        except ValidationError:
            logger.error("Dead-lettering malformed message %s", message.message_id)
            await message.reject(requeue=False)
            return

        try:
            outcome = await self._process(envelope)
        except InvalidEventPayloadError:
            logger.error(
                "Dead-lettering %s %s: invalid payload", envelope.event_type, envelope.event_id
            )
            await message.reject(requeue=False)
            return
        except Exception:
            logger.warning(
                "Processing %s %s failed; it will be re-delivered",
                envelope.event_type,
                envelope.event_id,
                exc_info=True,
            )
            await asyncio.sleep(self._retry_delay)
            await message.nack(requeue=True)
            return

        logger.info("Event %s %s: %s", envelope.event_type, envelope.event_id, outcome.value)
        await message.ack()

    async def _process(self, envelope: EventEnvelope) -> ProcessingOutcome:
        """Apply the event after earlier deliveries, reporting it to the tracker meanwhile.

        Only waiting and processing are tracked: a delivery that failed cannot change the read
        models any more, so requests do not wait for its retry delay and redelivery.
        """
        if self._tracker is None:
            async with self._processing:
                return await self._processor.process(envelope)
        async with self._tracker.track(), self._processing:
            return await self._processor.process(envelope)

    async def run(self) -> None:
        """Consume until cancelled; reconnect whenever the broker is unreachable."""
        while True:
            try:
                connection = await connect(self._settings)
            except Exception:
                logger.warning(
                    "Message broker unavailable; retrying in %.1fs", self._reconnect_delay
                )
                await asyncio.sleep(self._reconnect_delay)
                continue
            try:
                channel = await connection.channel()
                await channel.set_qos(prefetch_count=self._prefetch_count)
                queue = await declare_consumer_topology(channel, self._topology)
                await queue.consume(self.handle_message)
                logger.info("Consuming events from queue %s", self._topology.queue)
                # The robust connection restores the channel and consumer after reconnects.
                await asyncio.Future()
            except Exception:
                logger.warning(
                    "Event consumer failed; restarting in %.1fs",
                    self._reconnect_delay,
                    exc_info=True,
                )
                await asyncio.sleep(self._reconnect_delay)
            finally:
                with contextlib.suppress(Exception):
                    await connection.close()
