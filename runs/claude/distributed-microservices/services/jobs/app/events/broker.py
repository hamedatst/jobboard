"""RabbitMQ connection settings and topology shared by the event components."""

from dataclasses import dataclass, field

import aio_pika
from aio_pika.abc import AbstractChannel, AbstractExchange, AbstractRobustConnection

CONNECT_TIMEOUT_SECONDS = 10.0


@dataclass(frozen=True)
class BrokerConnectionSettings:
    host: str
    port: int
    user: str
    password: str = field(repr=False)
    vhost: str = "/"
    connection_name: str = "jobboard"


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
