"""ORM models owned by the Jobs service (database ``jobs``)."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, CheckConstraint, DateTime, Index, String, Uuid, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, BigIntPrimaryKey, JsonDocument, allowed_values_check
from app.domain import EmploymentType, JobStatus, WorkMode


class Job(Base):
    """A job posting.

    ``employer_id`` references a user owned by the Identity service. It is stored as a plain
    identifier because a foreign key cannot span service databases; ownership is enforced by
    this service's business logic. ``version`` increases on every change and is carried by job
    events so consumers can ignore stale or re-delivered updates.
    """

    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(
            allowed_values_check("status", [s.value for s in JobStatus]), name="status_valid"
        ),
        CheckConstraint(
            allowed_values_check("work_mode", [m.value for m in WorkMode]), name="work_mode_valid"
        ),
        CheckConstraint(
            allowed_values_check("employment_type", [t.value for t in EmploymentType]),
            name="employment_type_valid",
        ),
        Index("ix_jobs_employer_id", "employer_id"),
    )

    id: Mapped[int] = mapped_column(BigIntPrimaryKey, primary_key=True)
    employer_id: Mapped[int] = mapped_column(BigInteger)
    title: Mapped[str] = mapped_column(String(120))
    company_name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(5000))
    location: Mapped[str] = mapped_column(String(100))
    work_mode: Mapped[str] = mapped_column(String(20))
    employment_type: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(
        String(20), default=JobStatus.PUBLISHED.value, server_default=JobStatus.PUBLISHED.value
    )
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


# Supports the public listing: published jobs, newest first, with a stable tie-breaker.
Index("ix_jobs_public_listing", Job.status, Job.created_at.desc(), Job.id.desc())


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
