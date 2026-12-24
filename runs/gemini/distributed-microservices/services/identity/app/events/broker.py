from dataclasses import dataclass

import pika


@dataclass(frozen=True)
class BrokerConfig:
    broker_url: str
    exchange_name: str = "jobboard.events"
    exchange_type: str = "topic"

    def connection_parameters(self) -> pika.URLParameters:
        return pika.URLParameters(self.broker_url)


def declare_exchange(
    channel: pika.adapters.blocking_connection.BlockingChannel,
    config: BrokerConfig,
) -> None:
    """Declare the shared durable topic exchange used for domain choreography."""
    channel.exchange_declare(
        exchange=config.exchange_name,
        exchange_type=config.exchange_type,
        durable=True,
    )
