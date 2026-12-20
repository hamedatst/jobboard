"""Publishes event envelopes to RabbitMQ with publisher confirms."""

import asyncio
import logging
from typing import Protocol

import aio_pika
from aio_pika.abc import AbstractExchange, AbstractRobustConnection
from aio_pika.exceptions import PublishError

from app.events.broker import BrokerConnectionSettings, connect, declare_events_exchange
from app.events.envelope import EventEnvelope

logger = logging.getLogger(__name__)

PUBLISH_TIMEOUT_SECONDS = 10.0


class EventPublishError(Exception):
    """The event could not be handed over to the broker; it must be retried later."""


class UnroutableEventError(EventPublishError):
    """No queue is bound for the event's routing key yet, so the broker returned it."""


class EventPublisher(Protocol):
    async def connect(self) -> None: ...

    async def publish(self, envelope: EventEnvelope) -> None: ...


def build_message(envelope: EventEnvelope) -> aio_pika.Message:
    """Create a persistent AMQP message whose ``message_id`` is the event id."""
    return aio_pika.Message(
        body=envelope.to_bytes(),
        content_type="application/json",
        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
        message_id=str(envelope.event_id),
        type=envelope.event_type,
        timestamp=envelope.occurred_at,
        app_id=envelope.producer,
    )


class RabbitMQPublisher:
    """Lazily connects to the broker and publishes with mandatory routing.

    ``publish`` returns only after the broker confirms the message. Messages that no queue
    would receive raise :class:`UnroutableEventError` instead of being silently dropped,
    so the outbox keeps them until a consumer has declared its queue.
    """

    def __init__(self, settings: BrokerConnectionSettings, exchange_name: str) -> None:
        self._settings = settings
        self._exchange_name = exchange_name
        self._connection: AbstractRobustConnection | None = None
        self._exchange: AbstractExchange | None = None
        self._lock = asyncio.Lock()

    async def _get_exchange(self) -> AbstractExchange:
        async with self._lock:
            if self._exchange is None or self._connection is None or self._connection.is_closed:
                # Stored before use so that close() releases it if channel setup fails.
                self._connection = connection = await connect(self._settings)
                channel = await connection.channel(publisher_confirms=True, on_return_raises=True)
                self._exchange = await declare_events_exchange(channel, self._exchange_name)
                logger.info("Connected to message broker for publishing")
            return self._exchange

    async def connect(self) -> None:
        """Connect and declare the exchange now, so configuration problems surface early."""
        try:
            await self._get_exchange()
        except Exception as exc:
            await self.close()
            raise EventPublishError("Message broker unavailable") from exc

    async def publish(self, envelope: EventEnvelope) -> None:
        try:
            exchange = await self._get_exchange()
            await exchange.publish(
                build_message(envelope),
                routing_key=envelope.event_type,
                mandatory=True,
                timeout=PUBLISH_TIMEOUT_SECONDS,
            )
        except PublishError as exc:
            raise UnroutableEventError(f"Event type {envelope.event_type!r} is unroutable") from exc
        except Exception as exc:
            await self.close()
            raise EventPublishError("Message broker unavailable") from exc

    async def close(self) -> None:
        async with self._lock:
            connection, self._connection, self._exchange = self._connection, None, None
        if connection is not None and not connection.is_closed:
            try:
                await connection.close()
            except Exception:  # pragma: no cover - best effort during shutdown/reset
                logger.debug("Ignoring error while closing broker connection", exc_info=True)
