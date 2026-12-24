import asyncio
import contextlib
from unittest.mock import AsyncMock, MagicMock

import aio_pika
import pytest

from app.events.broker import BrokerConnectionSettings, ConsumerTopology, declare_consumer_topology
from app.events.consumer import RabbitMQEventConsumer
from app.events.contracts import CONSUMED_EVENT_TYPES, InvalidEventPayloadError
from app.events.envelope import EventEnvelope
from app.events.processor import ProcessingOutcome
from app.events.progress import DeliveryTracker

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


async def test_deliveries_in_progress_are_reported_to_the_tracker() -> None:
    release = asyncio.Event()

    class SlowProcessor(StubProcessor):
        async def process(self, envelope: EventEnvelope) -> ProcessingOutcome:
            await release.wait()
            return await super().process(envelope)

    tracker = DeliveryTracker(timeout=5)
    consumer = RabbitMQEventConsumer(
        BROKER, TOPOLOGY, SlowProcessor(ProcessingOutcome.APPLIED), retry_delay=0, tracker=tracker
    )
    message = valid_message()
    handling = asyncio.create_task(consumer.handle_message(message))  # type: ignore[arg-type]
    await asyncio.sleep(0)

    waiter = asyncio.create_task(tracker.catch_up())
    await asyncio.sleep(0.02)
    assert not waiter.done()

    release.set()
    assert await waiter is True
    await handling
    assert message.acked


async def test_failed_deliveries_waiting_for_redelivery_are_not_tracked() -> None:
    tracker = DeliveryTracker(timeout=0.5)
    processor = StubProcessor(RuntimeError("database unavailable"))
    consumer = RabbitMQEventConsumer(BROKER, TOPOLOGY, processor, retry_delay=60, tracker=tracker)
    message = valid_message()
    handling = asyncio.create_task(consumer.handle_message(message))  # type: ignore[arg-type]
    try:
        await asyncio.sleep(0)
        assert processor.received  # the attempt failed; the consumer waits before the nack

        async with asyncio.timeout(0.25):  # well below the tracker's timeout
            assert await tracker.catch_up() is True
        assert message.nacked_with_requeue is None
    finally:
        handling.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await handling


async def test_deliveries_are_applied_one_at_a_time_in_arrival_order() -> None:
    release_first = asyncio.Event()
    events: list[str] = []

    class OrderedProcessor(StubProcessor):
        async def process(self, envelope: EventEnvelope) -> ProcessingOutcome:
            events.append(f"start {envelope.event_type}")
            if envelope.event_type == "job.created":
                await release_first.wait()
            events.append(f"end {envelope.event_type}")
            return await super().process(envelope)

    consumer = consumer_for(OrderedProcessor(ProcessingOutcome.APPLIED))
    created, closed = (
        FakeMessage(EventEnvelope.new(event_type, {"job_id": 1}, producer="jobs").to_bytes())
        for event_type in ("job.created", "job.closed")
    )
    first = asyncio.create_task(consumer.handle_message(created))  # type: ignore[arg-type]
    second = asyncio.create_task(consumer.handle_message(closed))  # type: ignore[arg-type]
    await asyncio.sleep(0.02)
    assert events == ["start job.created"]  # the later delivery waits for the earlier one

    release_first.set()
    await asyncio.gather(first, second)
    assert events == ["start job.created", "end job.created", "start job.closed", "end job.closed"]
    assert created.acked
    assert closed.acked
