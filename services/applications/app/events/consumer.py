from dataclasses import dataclass
from uuid import UUID

import pika
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import JobProjection, ProcessedEvent
from app.events.contracts import (
    EVENT_JOB_CLOSED,
    EVENT_JOB_CREATED,
    EVENT_JOB_UPDATED,
    JOB_EVENT_ROUTING_KEY,
    IncomingEvent,
)


@dataclass(frozen=True)
class BrokerConsumerConfig:
    broker_url: str
    exchange_name: str = "jobboard.events"
    exchange_type: str = "topic"
    queue_name: str = "applications.job-events"
    routing_key: str = JOB_EVENT_ROUTING_KEY

    def connection_parameters(self) -> pika.URLParameters:
        return pika.URLParameters(self.broker_url)


def declare_consumer_topology(
    channel: pika.adapters.blocking_connection.BlockingChannel,
    config: BrokerConsumerConfig,
) -> None:
    """Declare durable exchange, queue, and binding for job lifecycle events."""
    channel.exchange_declare(
        exchange=config.exchange_name,
        exchange_type=config.exchange_type,
        durable=True,
    )
    channel.queue_declare(queue=config.queue_name, durable=True)
    channel.queue_bind(
        queue=config.queue_name,
        exchange=config.exchange_name,
        routing_key=config.routing_key,
    )


class JobEventProjector:
    """Idempotently updates the local JobProjection read model from job events."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def apply(self, event: IncomingEvent) -> bool:
        """Apply a job lifecycle event once. Returns False if already processed."""
        if event.event_type not in (EVENT_JOB_CREATED, EVENT_JOB_UPDATED, EVENT_JOB_CLOSED):
            return False

        with self._session_factory() as session:
            existing = session.get(ProcessedEvent, event.event_id)
            if existing is not None:
                return False

            payload = event.payload
            job_id = UUID(str(payload["job_id"]))
            projection = session.get(JobProjection, job_id)
            if projection is None:
                projection = JobProjection(
                    job_id=job_id,
                    employer_id=UUID(str(payload["employer_id"])),
                    title=str(payload["title"]),
                    company_name=str(payload["company_name"]),
                    status=str(payload["status"]),
                    updated_at=event.occurred_at,
                )
                session.add(projection)
            else:
                projection.employer_id = UUID(str(payload["employer_id"]))
                projection.title = str(payload["title"])
                projection.company_name = str(payload["company_name"])
                projection.status = str(payload["status"])
                projection.updated_at = event.occurred_at

            session.add(
                ProcessedEvent(
                    event_id=event.event_id,
                    event_type=event.event_type,
                )
            )
            session.commit()
            return True
