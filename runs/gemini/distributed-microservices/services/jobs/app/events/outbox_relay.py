import logging
import threading
from datetime import UTC, datetime
from typing import Protocol

from app.events.contracts import EventEnvelope
from app.repositories.job_repository import JobRepository

logger = logging.getLogger(__name__)


class EventPublisherProtocol(Protocol):
    def publish(self, envelope: EventEnvelope) -> None: ...


class OutboxRelay:
    """Relays committed outbox events to RabbitMQ with retry across outages and restarts."""

    def __init__(
        self,
        *,
        job_repository: JobRepository,
        publisher: EventPublisherProtocol,
        poll_interval_seconds: float = 2.0,
    ) -> None:
        self._job_repository = job_repository
        self._publisher = publisher
        self._poll_interval_seconds = poll_interval_seconds
        self._stop_event = threading.Event()
        self._wake_event = threading.Event()
        self._relay_lock = threading.Lock()
        self._thread: threading.Thread | None = None

    def relay_pending_once(self, batch_size: int = 50) -> int:
        with self._relay_lock:
            pending = self._job_repository.list_unpublished_outbox(limit=batch_size)
            published_count = 0
            for record in pending:
                occurred_at = (
                    record.occurred_at.replace(tzinfo=UTC)
                    if record.occurred_at.tzinfo is None
                    else record.occurred_at.astimezone(UTC)
                )
                envelope = EventEnvelope(
                    event_id=record.id,
                    event_type=record.event_type,
                    event_version=1,
                    occurred_at=occurred_at,
                    producer="jobs",
                    payload=record.payload,
                )
                try:
                    self._publisher.publish(envelope)
                except Exception:
                    logger.warning("Failed to publish outbox event %s; will retry", record.id)
                    self._job_repository.increment_outbox_attempts(record.id)
                    continue

                self._job_repository.mark_outbox_published(record.id, datetime.now(UTC))
                published_count += 1
            return published_count

    def flush_now(self) -> None:
        """Best-effort immediate relay after commit; background loop retries any failures."""
        try:
            self.relay_pending_once()
        except Exception:
            logger.warning("Immediate outbox flush failed; background relay will retry")
        self._wake_event.set()

    def notify(self) -> None:
        self._wake_event.set()

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._run_loop,
            name="jobs-outbox-relay",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        self._wake_event.set()
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.relay_pending_once()
            except Exception:
                logger.warning("Outbox relay poll failed; retrying shortly")
            self._wake_event.wait(timeout=self._poll_interval_seconds)
            self._wake_event.clear()
