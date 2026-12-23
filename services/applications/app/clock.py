"""Time helpers: every timestamp is handled in UTC."""

from datetime import UTC, datetime


def utc_now() -> datetime:
    return datetime.now(UTC)


def as_utc(value: datetime) -> datetime:
    """Return ``value`` in UTC; naive values (SQLite in tests) are stored UTC and tagged as such."""
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
