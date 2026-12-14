"""Shared Pydantic schema helpers for API responses."""

from datetime import UTC, datetime
from typing import Annotated

from pydantic import AfterValidator


def ensure_utc_datetime(value: datetime) -> datetime:
    """Attach UTC timezone when naive, or normalize aware datetimes to UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


UtcDateTime = Annotated[datetime, AfterValidator(ensure_utc_datetime)]
