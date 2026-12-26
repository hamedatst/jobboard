"""Explicit public interface of the `jobs` module.

Other modules may import ONLY from this module (`jobs.public`).
Persistence models, database queries, and internal layers are never exposed here.
"""

from dataclasses import dataclass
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
