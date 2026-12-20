"""Event envelope used for every message published on the events exchange."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class EventEnvelope(BaseModel):
    """Self-describing event message (JSON).

    ``event_id`` is unique per event and lets consumers discard duplicate deliveries.
    ``event_type`` doubles as the RabbitMQ routing key.
    """

    model_config = ConfigDict(frozen=True)

    event_id: uuid.UUID
    event_type: str = Field(min_length=1, max_length=100)
    event_version: int = Field(default=1, ge=1)
    occurred_at: AwareDatetime
    producer: str = Field(min_length=1, max_length=50)
    data: dict[str, Any]

    @classmethod
    def new(cls, event_type: str, data: dict[str, Any], *, producer: str) -> EventEnvelope:
        return cls(
            event_id=uuid.uuid4(),
            event_type=event_type,
            occurred_at=datetime.now(UTC),
            producer=producer,
            data=data,
        )

    def to_bytes(self) -> bytes:
        return self.model_dump_json().encode("utf-8")
