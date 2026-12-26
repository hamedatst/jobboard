"""Domain value types for the `applications` module."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum


class ApplicationStatus(StrEnum):
    """Application review statuses defined by the SRS."""

    SUBMITTED = "Submitted"
    REVIEWED = "Reviewed"
    REJECTED = "Rejected"


@dataclass(frozen=True, slots=True)
class ApplicationRecord:
    """Core application projection returned by `applications` use cases."""

    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class CandidateApplicationItem:
    """Candidate-facing application view enriched with job title."""

    application: ApplicationRecord
    job_title: str


@dataclass(frozen=True, slots=True)
class EmployerApplicationItem:
    """Employer-facing applicant view enriched with candidate email."""

    application: ApplicationRecord
    candidate_email: str


@dataclass(frozen=True, slots=True)
class CandidateApplicationPage:
    """Paginated slice of candidate applications."""

    items: list[CandidateApplicationItem]
    page: int
    page_size: int
    total: int


@dataclass(frozen=True, slots=True)
class EmployerApplicationPage:
    """Paginated slice of employer job applications."""

    items: list[EmployerApplicationItem]
    page: int
    page_size: int
    total: int
