from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

EVENT_JOB_CREATED = "job.created"
EVENT_JOB_UPDATED = "job.updated"
EVENT_JOB_CLOSED = "job.closed"


@dataclass(frozen=True)
class EventEnvelope:
    event_id: UUID
    event_type: str
    event_version: int
    occurred_at: datetime
    producer: str
    payload: dict[str, Any]

    @classmethod
    def create(
        cls,
        *,
        event_type: str,
        payload: dict[str, Any],
        producer: str = "jobs",
        event_version: int = 1,
    ) -> "EventEnvelope":
        return cls(
            event_id=uuid4(),
            event_type=event_type,
            event_version=event_version,
            occurred_at=datetime.now(UTC),
            producer=producer,
            payload=payload,
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "event_id": str(self.event_id),
            "event_type": self.event_type,
            "event_version": self.event_version,
            "occurred_at": self.occurred_at.isoformat(),
            "producer": self.producer,
            "payload": self.payload,
        }
