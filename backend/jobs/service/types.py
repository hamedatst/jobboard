"""Domain value types for the `jobs` module."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum


class WorkMode(StrEnum):
    """Supported job work modes defined by the SRS."""

    REMOTE = "Remote"
    HYBRID = "Hybrid"
    ON_SITE = "On-site"


class EmploymentType(StrEnum):
    """Supported employment types defined by the SRS."""

    FULL_TIME = "Full-time"
    PART_TIME = "Part-time"
    INTERNSHIP = "Internship"


class JobStatus(StrEnum):
    """Lifecycle statuses of a job posting."""

    PUBLISHED = "Published"
    CLOSED = "Closed"


@dataclass(frozen=True, slots=True)
class JobSummary:
    """Public read-only projection of a job posting for cross-module consumers."""

    id: int
    employer_id: int
    title: str
    status: JobStatus


@dataclass(frozen=True, slots=True)
class JobRecord:
    """Full job projection returned by `jobs` module use cases."""

    id: int
    employer_id: int
    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkMode
    employment_type: EmploymentType
    status: JobStatus
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class JobPage:
    """Paginated slice of job records."""

    items: list[JobRecord]
    page: int
    page_size: int
    total: int
