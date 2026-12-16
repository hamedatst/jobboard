"""Candidate applications for job postings."""

from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, string_enum
from app.db.models.mixins import TimestampsMixin
from app.domain.enums import ApplicationStatus

COVER_LETTER_MAX_LENGTH = 1000
RESUME_URL_MAX_LENGTH = 2048


class Application(TimestampsMixin, Base):
    __tablename__ = "applications"
    # A candidate may apply to a given job only once (SRS database constraint).
    __table_args__ = (UniqueConstraint("job_id", "candidate_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="RESTRICT"))
    candidate_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
    )
    cover_letter: Mapped[str] = mapped_column(String(COVER_LETTER_MAX_LENGTH))
    resume_url: Mapped[str | None] = mapped_column(String(RESUME_URL_MAX_LENGTH))
    status: Mapped[ApplicationStatus] = mapped_column(
        string_enum(ApplicationStatus, "application_status"),
        default=ApplicationStatus.SUBMITTED,
        server_default=ApplicationStatus.SUBMITTED.value,
    )
