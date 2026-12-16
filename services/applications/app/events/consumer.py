import json
import logging
import threading
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

import pika
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import JobProjection, ProcessedEvent
from app.events.contracts import (
    EVENT_JOB_CLOSED,
    EVENT_JOB_CREATED,
    EVENT_JOB_UPDATED,
    JOB_EVENT_ROUTING_KEY,
    IncomingEvent,
)

logger = logging.getLogger(__name__)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


@dataclass(frozen=True)
class BrokerConsumerConfig:
    broker_url: str
    exchange_name: str = "jobboard.events"
    exchange_type: str = "topic"
    queue_name: str = "applications.job-events"
    routing_key: str = JOB_EVENT_ROUTING_KEY

    def connection_parameters(self) -> pika.URLParameters:
        params = pika.URLParameters(self.broker_url)
        params.socket_timeout = 3.0
        params.blocked_connection_timeout = 3.0
        params.heartbeat = 30
        return params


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
        """Apply a job lifecycle event once. Returns False if ignored or already processed."""
        if event.event_type not in (EVENT_JOB_CREATED, EVENT_JOB_UPDATED, EVENT_JOB_CLOSED):
            return False

        event_occurred_at = _ensure_utc(event.occurred_at)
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
                    updated_at=event_occurred_at,
                )
                session.add(projection)
            elif _ensure_utc(projection.updated_at) <= event_occurred_at:
                projection.employer_id = UUID(str(payload["employer_id"]))
                projection.title = str(payload["title"])
                projection.company_name = str(payload["company_name"])
                projection.status = str(payload["status"])
                projection.updated_at = event_occurred_at

            session.add(
                ProcessedEvent(
                    event_id=event.event_id,
                    event_type=event.event_type,
                )
            )
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
                return False
            return True

    def handle_raw_message(self, body: bytes) -> bool:
        """Decode raw UTF-8 JSON broker payload and apply it to the local read model."""
        raw = json.loads(body.decode("utf-8"))
        event = IncomingEvent.from_dict(raw)
        return self.apply(event)


class JobEventConsumerWorker:
    """Background RabbitMQ consumer keeping JobProjection synchronized with Jobs events."""

    def __init__(
        self,
        *,
        config: BrokerConsumerConfig,
        projector: JobEventProjector,
        reconnect_delay_seconds: float = 2.0,
    ) -> None:
        self._config = config
        self._projector = projector
        self._reconnect_delay_seconds = reconnect_delay_seconds
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._run_loop,
            name="applications-job-events-consumer",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            connection: pika.BlockingConnection | None = None
            try:
                connection = pika.BlockingConnection(self._config.connection_parameters())
                channel = connection.channel()
                declare_consumer_topology(channel, self._config)
                channel.basic_qos(prefetch_count=10)

                for method_frame, _properties, body in channel.consume(
                    queue=self._config.queue_name,
                    auto_ack=False,
                    inactivity_timeout=1.0,
                ):
                    if self._stop_event.is_set():
                        break
                    if method_frame is None or body is None:
                        continue

                    try:
                        self._projector.handle_raw_message(body)
                    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
                        logger.warning(
                            "Discarding malformed event message delivery_tag=%s",
                            method_frame.delivery_tag,
                        )
                        channel.basic_nack(delivery_tag=method_frame.delivery_tag, requeue=False)
                    except SQLAlchemyError:
                        logger.warning(
                            "Database unavailable while processing event; requeuing tag=%s",
                            method_frame.delivery_tag,
                        )
                        channel.basic_nack(delivery_tag=method_frame.delivery_tag, requeue=True)
                        self._stop_event.wait(timeout=self._reconnect_delay_seconds)
                    else:
                        channel.basic_ack(delivery_tag=method_frame.delivery_tag)
            except Exception:
                logger.warning("Broker consumer connection interrupted; reconnecting shortly")
                self._stop_event.wait(timeout=self._reconnect_delay_seconds)
            finally:
                if connection is not None and connection.is_open:
                    try:
                        connection.close()
                    except Exception:
                        pass
