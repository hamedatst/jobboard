import json
from dataclasses import dataclass

import pika

from app.events.contracts import EventEnvelope


@dataclass(frozen=True)
class BrokerConfig:
    broker_url: str
    exchange_name: str = "jobboard.events"
    exchange_type: str = "topic"

    def connection_parameters(self) -> pika.URLParameters:
        params = pika.URLParameters(self.broker_url)
        params.socket_timeout = 2.0
        params.blocked_connection_timeout = 2.0
        params.connection_attempts = 1
        return params


class JobEventPublisher:
    """Publishes durable domain events to the RabbitMQ topic exchange."""

    def __init__(self, config: BrokerConfig) -> None:
        self._config = config

    def publish(self, envelope: EventEnvelope) -> None:
        connection = pika.BlockingConnection(self._config.connection_parameters())
        try:
            channel = connection.channel()
            channel.exchange_declare(
                exchange=self._config.exchange_name,
                exchange_type=self._config.exchange_type,
                durable=True,
            )
            channel.confirm_delivery()
            channel.basic_publish(
                exchange=self._config.exchange_name,
                routing_key=envelope.event_type,
                body=json.dumps(envelope.to_dict()).encode("utf-8"),
                properties=pika.BasicProperties(
                    content_type="application/json",
                    delivery_mode=pika.DeliveryMode.Persistent,
                    message_id=str(envelope.event_id),
                    type=envelope.event_type,
                ),
                mandatory=False,
            )
        finally:
            connection.close()
