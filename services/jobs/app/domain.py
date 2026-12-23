"""Domain vocabulary shared by the layers of the Jobs service."""

from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum


class JobStatus(StrEnum):
    PUBLISHED = "Published"
    CLOSED = "Closed"


class WorkMode(StrEnum):
    REMOTE = "Remote"
    HYBRID = "Hybrid"
    ON_SITE = "On-site"


class EmploymentType(StrEnum):
    FULL_TIME = "Full-time"
    PART_TIME = "Part-time"
    INTERNSHIP = "Internship"


class Role(StrEnum):
    """Account role, as asserted by access tokens issued by the Identity service."""

    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


# Field limits from the SRS ("Job management"), enforced by the API schemas.
TITLE_LENGTH = (3, 120)
COMPANY_NAME_LENGTH = (2, 100)
DESCRIPTION_LENGTH = (30, 5000)
LOCATION_LENGTH = (2, 100)

# Pagination (SRS "Search and pagination"). The SRS accepts any positive page size, so both
# values are only bounded by the 32-bit integer range, which keeps LIMIT/OFFSET (at most 2**62)
# within PostgreSQL's BIGINT. A large page size returns at most the matching jobs.
DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 2**31 - 1
MAX_PAGE = 2**31 - 1
# Longest accepted keyword or location filter.
MAX_FILTER_LENGTH = 200


@dataclass(frozen=True)
class JobFields:
    """The six descriptive fields an employer supplies for a job."""

    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkMode
    employment_type: EmploymentType


@dataclass(frozen=True)
class JobFilters:
    """Public search criteria; ``None`` means "no restriction"."""

    query: str | None = None
    location: str | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None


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
