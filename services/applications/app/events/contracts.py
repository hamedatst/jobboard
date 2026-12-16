from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

EVENT_JOB_CREATED = "job.created"
EVENT_JOB_UPDATED = "job.updated"
EVENT_JOB_CLOSED = "job.closed"
JOB_EVENT_ROUTING_KEY = "job.*"


@dataclass(frozen=True)
class IncomingEvent:
    event_id: UUID
    event_type: str
    event_version: int
    occurred_at: datetime
    producer: str
    payload: dict[str, Any]

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> "IncomingEvent":
        return cls(
            event_id=UUID(str(raw["event_id"])),
            event_type=str(raw["event_type"]),
            event_version=int(raw.get("event_version", 1)),
            occurred_at=datetime.fromisoformat(str(raw["occurred_at"])),
            producer=str(raw.get("producer", "")),
            payload=dict(raw["payload"]),
        )
