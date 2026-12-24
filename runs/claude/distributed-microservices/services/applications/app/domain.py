"""Domain vocabulary shared by the layers of the Applications service."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum


class ApplicationStatus(StrEnum):
    SUBMITTED = "Submitted"
    REVIEWED = "Reviewed"
    REJECTED = "Rejected"


class JobStatus(StrEnum):
    """Job status as replicated from the Jobs service."""

    PUBLISHED = "Published"
    CLOSED = "Closed"


class Role(StrEnum):
    """Account role as replicated from the Identity service."""

    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


@dataclass(frozen=True)
class JobSnapshotData:
    """Replicated state of a job, independent of the event wire format."""

    job_id: int
    employer_id: int
    title: str
    company_name: str
    status: JobStatus
    version: int
    source_updated_at: datetime


@dataclass(frozen=True)
class UserSnapshotData:
    """Replicated state of a user account, independent of the event wire format."""

    user_id: int
    email: str
    role: Role


# Field limits from the SRS ("Application submission" and "Application resources"),
# enforced by the API schemas and matching the column sizes.
COVER_LETTER_LENGTH = (20, 1000)
RESUME_URL_MAX_LENGTH = 2048

# Pagination, as for the Jobs service (SRS "Search and pagination"): any positive page size,
# bounded only by the 32-bit integer range so that LIMIT/OFFSET stay within BIGINT.
DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 2**31 - 1
MAX_PAGE = 2**31 - 1


@dataclass(frozen=True)
class ApplicationSubmission:
    """What a candidate supplies when applying for a job."""

    cover_letter: str
    resume_url: str | None = None


@dataclass(frozen=True)
class PageRequest:
    page: int = 1
    page_size: int = DEFAULT_PAGE_SIZE

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


@dataclass(frozen=True)
class Page[ItemT]:
    items: Sequence[ItemT]
    page: int
    page_size: int
    total: int
