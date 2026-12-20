"""RabbitMQ connection settings and topology used by the event consumer."""

from dataclasses import dataclass, field

import aio_pika
from aio_pika.abc import AbstractChannel, AbstractExchange, AbstractQueue, AbstractRobustConnection

CONNECT_TIMEOUT_SECONDS = 10.0


@dataclass(frozen=True)
class BrokerConnectionSettings:
    host: str
    port: int
    user: str
    password: str = field(repr=False)
    vhost: str = "/"
    connection_name: str = "jobboard"


@dataclass(frozen=True)
class ConsumerTopology:
    """Queues and bindings owned by this service.

    The queue is durable and bound only to the event types this service handles. Messages
    that can never be processed (malformed) are dead-lettered for inspection.
    """

    exchange: str
    queue: str
    routing_keys: tuple[str, ...]
    dead_letter_exchange: str
    dead_letter_queue: str


async def connect(settings: BrokerConnectionSettings) -> AbstractRobustConnection:
    """Open a robust connection that reconnects automatically after broker restarts."""
    return await aio_pika.connect_robust(
        host=settings.host,
        port=settings.port,
        login=settings.user,
        password=settings.password,
        virtualhost=settings.vhost,
        timeout=CONNECT_TIMEOUT_SECONDS,
        client_properties={"connection_name": settings.connection_name},
    )


async def declare_events_exchange(channel: AbstractChannel, name: str) -> AbstractExchange:
    """Declare the durable topic exchange that carries all domain events."""
    return await channel.declare_exchange(name, aio_pika.ExchangeType.TOPIC, durable=True)


async def declare_consumer_topology(
    channel: AbstractChannel, topology: ConsumerTopology
) -> AbstractQueue:
    exchange = await declare_events_exchange(channel, topology.exchange)

    dead_letter_exchange = await channel.declare_exchange(
        topology.dead_letter_exchange, aio_pika.ExchangeType.FANOUT, durable=True
    )
    dead_letter_queue = await channel.declare_queue(topology.dead_letter_queue, durable=True)
    await dead_letter_queue.bind(dead_letter_exchange)

    queue = await channel.declare_queue(
        topology.queue,
        durable=True,
        arguments={"x-dead-letter-exchange": topology.dead_letter_exchange},
    )
    for routing_key in topology.routing_keys:
        await queue.bind(exchange, routing_key=routing_key)
    return queue
