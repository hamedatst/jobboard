from unittest.mock import AsyncMock, MagicMock

import aio_pika
import pytest

from app.events.broker import BrokerConnectionSettings, ConsumerTopology, declare_consumer_topology
from app.events.consumer import RabbitMQEventConsumer
from app.events.contracts import CONSUMED_EVENT_TYPES, InvalidEventPayloadError
from app.events.envelope import EventEnvelope
from app.events.processor import ProcessingOutcome

BROKER = BrokerConnectionSettings(host="broker", port=5672, user="jobboard", password="secret")
TOPOLOGY = ConsumerTopology(
    exchange="jobboard.events",
    queue="applications.events",
    routing_keys=CONSUMED_EVENT_TYPES,
    dead_letter_exchange="applications.events.dlx",
    dead_letter_queue="applications.events.dlq",
)


class FakeMessage:
    def __init__(self, body: bytes) -> None:
        self.body = body
        self.message_id = "test-message"
        self.acked = False
        self.rejected_with_requeue: bool | None = None
        self.nacked_with_requeue: bool | None = None

    async def ack(self) -> None:
        self.acked = True

    async def reject(self, requeue: bool = False) -> None:
        self.rejected_with_requeue = requeue

    async def nack(self, requeue: bool = True) -> None:
        self.nacked_with_requeue = requeue


class StubProcessor:
    def __init__(self, result: ProcessingOutcome | Exception) -> None:
        self.result = result
        self.received: list[EventEnvelope] = []

    async def process(self, envelope: EventEnvelope) -> ProcessingOutcome:
        self.received.append(envelope)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def consumer_for(processor: StubProcessor) -> RabbitMQEventConsumer:
    return RabbitMQEventConsumer(BROKER, TOPOLOGY, processor, retry_delay=0)


def valid_message() -> FakeMessage:
    envelope = EventEnvelope.new("user.registered", {"user_id": 1}, producer="identity")
    return FakeMessage(envelope.to_bytes())


@pytest.mark.parametrize("outcome", list(ProcessingOutcome))
async def test_processed_messages_are_acknowledged(outcome: ProcessingOutcome) -> None:
    message = valid_message()

    await consumer_for(StubProcessor(outcome)).handle_message(message)  # type: ignore[arg-type]

    assert message.acked


async def test_malformed_messages_are_dead_lettered() -> None:
    processor = StubProcessor(ProcessingOutcome.APPLIED)
    message = FakeMessage(b"not json")

    await consumer_for(processor).handle_message(message)  # type: ignore[arg-type]

    assert message.rejected_with_requeue is False
    assert not message.acked
    assert processor.received == []


async def test_invalid_payloads_are_dead_lettered() -> None:
    message = valid_message()

    await consumer_for(StubProcessor(InvalidEventPayloadError("bad"))).handle_message(message)  # type: ignore[arg-type]

    assert message.rejected_with_requeue is False


async def test_transient_failures_are_requeued_for_redelivery() -> None:
    message = valid_message()

    await consumer_for(StubProcessor(ConnectionError("db down"))).handle_message(message)  # type: ignore[arg-type]

    assert message.nacked_with_requeue is True
    assert not message.acked


async def test_topology_declares_durable_queue_bound_to_consumed_events() -> None:
    queue = MagicMock(bind=AsyncMock())
    dead_letter_queue = MagicMock(bind=AsyncMock())
    exchange, dead_letter_exchange = MagicMock(), MagicMock()
    channel = MagicMock(
        declare_exchange=AsyncMock(side_effect=[exchange, dead_letter_exchange]),
        declare_queue=AsyncMock(side_effect=[dead_letter_queue, queue]),
    )

    result = await declare_consumer_topology(channel, TOPOLOGY)

    assert result is queue
    channel.declare_exchange.assert_any_await(
        "jobboard.events", aio_pika.ExchangeType.TOPIC, durable=True
    )
    channel.declare_queue.assert_any_await(
        "applications.events",
        durable=True,
        arguments={"x-dead-letter-exchange": "applications.events.dlx"},
    )
    bound_keys = [call.kwargs["routing_key"] for call in queue.bind.await_args_list]
    assert bound_keys == list(CONSUMED_EVENT_TYPES)
    dead_letter_queue.bind.assert_awaited_once_with(dead_letter_exchange)
