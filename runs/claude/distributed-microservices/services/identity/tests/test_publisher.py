from typing import Any
from unittest.mock import AsyncMock, MagicMock

import aio_pika
import pytest
from aio_pika.exceptions import PublishError
from aiormq.abc import DeliveredMessage
from pamqp.commands import Basic
from pamqp.header import ContentHeader

from app.events.broker import BrokerConnectionSettings
from app.events.envelope import EventEnvelope
from app.events.publisher import (
    EventPublishError,
    RabbitMQPublisher,
    UnroutableEventError,
    build_message,
)

BROKER = BrokerConnectionSettings(host="broker", port=5672, user="jobboard", password="secret")


def make_envelope() -> EventEnvelope:
    return EventEnvelope.new("user.registered", {"user_id": 1}, producer="identity")


def test_message_is_persistent_json_carrying_the_event_identity() -> None:
    envelope = make_envelope()

    message = build_message(envelope)

    assert message.delivery_mode == aio_pika.DeliveryMode.PERSISTENT
    assert message.content_type == "application/json"
    assert message.message_id == str(envelope.event_id)
    assert message.type == "user.registered"
    assert EventEnvelope.model_validate_json(message.body) == envelope


class FakeExchange:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.calls: list[dict[str, Any]] = []

    async def publish(self, message: aio_pika.Message, routing_key: str, **options: Any) -> None:
        self.calls.append({"message": message, "routing_key": routing_key, **options})
        if self.error is not None:
            raise self.error


async def test_publish_uses_event_type_as_mandatory_routing_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    exchange = FakeExchange()
    publisher = RabbitMQPublisher(BROKER, "jobboard.events")
    monkeypatch.setattr(publisher, "_get_exchange", AsyncMock(return_value=exchange))

    await publisher.publish(make_envelope())

    assert exchange.calls[0]["routing_key"] == "user.registered"
    assert exchange.calls[0]["mandatory"] is True


def returned_message_error() -> PublishError:
    returned = DeliveredMessage(
        delivery=Basic.Return(reply_code=312, reply_text="NO_ROUTE", routing_key="user.registered"),
        header=ContentHeader(),
        body=b"{}",
        channel=MagicMock(),
    )
    return PublishError(returned, MagicMock())


async def test_returned_message_raises_unroutable_error(monkeypatch: pytest.MonkeyPatch) -> None:
    exchange = FakeExchange(error=returned_message_error())
    publisher = RabbitMQPublisher(BROKER, "jobboard.events")
    monkeypatch.setattr(publisher, "_get_exchange", AsyncMock(return_value=exchange))

    with pytest.raises(UnroutableEventError):
        await publisher.publish(make_envelope())


async def test_connection_failure_raises_retryable_publish_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.events.publisher.connect", AsyncMock(side_effect=ConnectionError("refused"))
    )
    publisher = RabbitMQPublisher(BROKER, "jobboard.events")

    with pytest.raises(EventPublishError) as error:
        await publisher.publish(make_envelope())

    assert not isinstance(error.value, UnroutableEventError)


async def test_connect_failure_raises_retryable_publish_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.events.publisher.connect", AsyncMock(side_effect=ConnectionError("refused"))
    )
    publisher = RabbitMQPublisher(BROKER, "jobboard.events")

    with pytest.raises(EventPublishError):
        await publisher.connect()
