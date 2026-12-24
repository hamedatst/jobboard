"""ORM models owned by the Applications service (database ``applications``)."""

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, BigIntPrimaryKey, allowed_values_check
from app.domain import ApplicationStatus, JobStatus, Role


class JobSnapshot(Base):
    """Local read model of a job owned by the Jobs service, maintained from job events.

    Only the fields this service needs are replicated: owner (authorization), status (whether
    applications are accepted) and the details shown in application listings.
    """

    __tablename__ = "job_snapshots"
    __table_args__ = (
        CheckConstraint(
            allowed_values_check("status", [s.value for s in JobStatus]), name="status_valid"
        ),
    )

    job_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    employer_id: Mapped[int] = mapped_column(BigInteger)
    title: Mapped[str] = mapped_column(String(120))
    company_name: Mapped[str] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(20))
    version: Mapped[int]
    source_updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class UserSnapshot(Base):
    """Local read model of an account owned by the Identity service (from user events)."""

    __tablename__ = "user_snapshots"
    __table_args__ = (
        CheckConstraint(allowed_values_check("role", [r.value for r in Role]), name="role_valid"),
    )

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    email: Mapped[str] = mapped_column(String(320))
    role: Mapped[str] = mapped_column(String(20))
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Application(Base):
    """A candidate's application to a job.

    ``job_id`` references the local job read model; ``candidate_id`` identifies a user owned by
    the Identity service and is validated from the access token by the business logic.
    """

    __tablename__ = "applications"
    __table_args__ = (
        UniqueConstraint("job_id", "candidate_id"),
        CheckConstraint(
            allowed_values_check("status", [s.value for s in ApplicationStatus]),
            name="status_valid",
        ),
        Index("ix_applications_candidate_id", "candidate_id"),
    )

    id: Mapped[int] = mapped_column(BigIntPrimaryKey, primary_key=True)
    job_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("job_snapshots.job_id"))
    candidate_id: Mapped[int] = mapped_column(BigInteger)
    cover_letter: Mapped[str] = mapped_column(String(1000))
    resume_url: Mapped[str | None] = mapped_column(String(2048), default=None)
    status: Mapped[str] = mapped_column(
        String(20),
        default=ApplicationStatus.SUBMITTED.value,
        server_default=ApplicationStatus.SUBMITTED.value,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ProcessedEvent(Base):
    """Inbox of consumed event ids; makes event handling idempotent."""

    __tablename__ = "processed_events"

    event_id: Mapped[uuid.UUID] = mapped_column(Uuid(), primary_key=True)
    event_type: Mapped[str] = mapped_column(String(100))
    processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
