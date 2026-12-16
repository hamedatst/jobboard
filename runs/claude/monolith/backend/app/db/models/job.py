"""Job postings owned by employers."""

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, string_enum
from app.db.models.mixins import TimestampsMixin
from app.domain.enums import EmploymentType, JobStatus, WorkMode

TITLE_MAX_LENGTH = 120
COMPANY_NAME_MAX_LENGTH = 100
DESCRIPTION_MAX_LENGTH = 5000
LOCATION_MAX_LENGTH = 100


class Job(TimestampsMixin, Base):
    __tablename__ = "jobs"

    id: Mapped[int] = mapped_column(primary_key=True)
    employer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
    )
    title: Mapped[str] = mapped_column(String(TITLE_MAX_LENGTH))
    company_name: Mapped[str] = mapped_column(String(COMPANY_NAME_MAX_LENGTH))
    description: Mapped[str] = mapped_column(String(DESCRIPTION_MAX_LENGTH))
    location: Mapped[str] = mapped_column(String(LOCATION_MAX_LENGTH))
    work_mode: Mapped[WorkMode] = mapped_column(string_enum(WorkMode, "work_mode"))
    employment_type: Mapped[EmploymentType] = mapped_column(
        string_enum(EmploymentType, "employment_type"),
    )
    status: Mapped[JobStatus] = mapped_column(
        string_enum(JobStatus, "job_status"),
        default=JobStatus.PUBLISHED,
        server_default=JobStatus.PUBLISHED.value,
    )
