"""Persistence model of the applications module (data-access layer, internal)."""

from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Identity, Index, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from applications.domain import COVER_LETTER_LENGTH, RESUME_URL_MAX_LENGTH, ApplicationStatus
from shared.database import Base, UtcDateTime

_ALLOWED_STATUSES = ", ".join(f"'{status}'" for status in ApplicationStatus)


class ApplicationRecord(Base):
    """Row of the ``applications`` table, owned by the applications module.

    ``job_id`` and ``candidate_id`` reference ``jobs`` (jobs module) and
    ``users`` (identity module) by table name only: foreign keys are the sole
    database-level dependency between the modules. Without cascading deletes,
    the database keeps applications from losing their job or candidate.
    """

    __tablename__ = "applications"
    __table_args__ = (
        # One application per candidate and job (SRS: data model).
        UniqueConstraint("job_id", "candidate_id"),
        CheckConstraint(f"status IN ({_ALLOWED_STATUSES})", name="status"),
    )
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012 - SQLAlchemy declarative API

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"))
    candidate_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    cover_letter: Mapped[str] = mapped_column(String(COVER_LETTER_LENGTH[1]))
    resume_url: Mapped[str | None] = mapped_column(String(RESUME_URL_MAX_LENGTH))
    status: Mapped[str] = mapped_column(
        String(20), server_default=ApplicationStatus.SUBMITTED.value
    )
    created_at: Mapped[datetime] = mapped_column(UtcDateTime(), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        UtcDateTime(), server_default=func.now(), onupdate=func.now()
    )


# Candidate's applications, newest first.
Index(
    "ix_applications_candidate_id_created_at",
    ApplicationRecord.candidate_id,
    ApplicationRecord.created_at,
)
# A job's applicants, newest first.
Index("ix_applications_job_id_created_at", ApplicationRecord.job_id, ApplicationRecord.created_at)
