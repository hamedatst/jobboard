"""ORM models owned by the Identity service (database ``identity``)."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, Index, String, Uuid, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, BigIntPrimaryKey, JsonDocument, allowed_values_check
from app.domain import Role


class User(Base):
    """A registered account. Email uniqueness is case-insensitive (``lower(email)``)."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(allowed_values_check("role", [r.value for r in Role]), name="role_valid"),
    )

    id: Mapped[int] = mapped_column(BigIntPrimaryKey, primary_key=True)
    email: Mapped[str] = mapped_column(String(320))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


Index("uq_users_email_lower", func.lower(User.email), unique=True)


class OutboxEvent(Base):
    """Transactional outbox: events committed together with the state change they describe.

    The outbox relay publishes rows in ``id`` order and sets ``published_at`` once the
    broker has confirmed the message.
    """

    __tablename__ = "outbox_events"

    id: Mapped[int] = mapped_column(BigIntPrimaryKey, primary_key=True)
    event_id: Mapped[uuid.UUID] = mapped_column(Uuid(), unique=True)
    event_type: Mapped[str] = mapped_column(String(100))
    event_version: Mapped[int] = mapped_column(default=1, server_default="1")
    payload: Mapped[dict[str, Any]] = mapped_column(JsonDocument)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)

    __table_args__ = (
        Index("ix_outbox_events_unpublished", "id", postgresql_where=text("published_at IS NULL")),
    )
