"""Persistence model owned exclusively by the `jobs` module."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from shared.database import Base


class Job(Base):
    """Job posting persisted in the `jobs` table.

    Cross-module database integrity is enforced via a foreign key to `users.id`
    without importing the `identity` module's persistence model.
    """

    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(
            "work_mode IN ('Remote', 'Hybrid', 'On-site')",
            name="ck_jobs_work_mode",
        ),
        CheckConstraint(
            "employment_type IN ('Full-time', 'Part-time', 'Internship')",
            name="ck_jobs_employment_type",
        ),
        CheckConstraint(
            "status IN ('Published', 'Closed')",
            name="ck_jobs_status",
        ),
        Index("ix_jobs_employer_id", "employer_id"),
        Index("ix_jobs_status_created_at", "status", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    employer_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    company_name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    location: Mapped[str] = mapped_column(String(100), nullable=False)
    work_mode: Mapped[str] = mapped_column(String(20), nullable=False)
    employment_type: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="Published",
        server_default="Published",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
