"""Persistence model of the jobs module (data-access layer, internal)."""

from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Identity, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from jobs.domain import (
    COMPANY_NAME_LENGTH,
    DESCRIPTION_LENGTH,
    LOCATION_LENGTH,
    TITLE_LENGTH,
    EmploymentType,
    JobStatus,
    WorkMode,
)
from shared.database import Base, UtcDateTime


def _one_of(column: str, values: type[WorkMode | EmploymentType | JobStatus]) -> str:
    allowed = ", ".join(f"'{value}'" for value in values)
    return f"{column} IN ({allowed})"


class JobRecord(Base):
    """Row of the ``jobs`` table, owned by the jobs module.

    ``employer_id`` references ``users`` (owned by the identity module) by
    table name only: the foreign key is the sole database-level dependency
    between the modules.
    """

    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(_one_of("work_mode", WorkMode), name="work_mode"),
        CheckConstraint(_one_of("employment_type", EmploymentType), name="employment_type"),
        CheckConstraint(_one_of("status", JobStatus), name="status"),
    )
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012 - SQLAlchemy declarative API

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    employer_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    title: Mapped[str] = mapped_column(String(TITLE_LENGTH[1]))
    company_name: Mapped[str] = mapped_column(String(COMPANY_NAME_LENGTH[1]))
    description: Mapped[str] = mapped_column(String(DESCRIPTION_LENGTH[1]))
    location: Mapped[str] = mapped_column(String(LOCATION_LENGTH[1]))
    work_mode: Mapped[str] = mapped_column(String(20))
    employment_type: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), server_default=JobStatus.PUBLISHED.value)
    created_at: Mapped[datetime] = mapped_column(UtcDateTime(), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        UtcDateTime(), server_default=func.now(), onupdate=func.now()
    )


# Public listing: published jobs, newest first (id breaks ties in creation time).
Index("ix_jobs_status_created_at", JobRecord.status, JobRecord.created_at, JobRecord.id)
# Employer listing and ownership lookups.
Index("ix_jobs_employer_id_created_at", JobRecord.employer_id, JobRecord.created_at)
