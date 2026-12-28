"""Domain types, rules and errors of the jobs module."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from shared.errors import NotFoundError, PermissionDeniedError

# Field lengths in characters, after removing surrounding whitespace (SRS: Job management).
TITLE_LENGTH = (3, 120)
COMPANY_NAME_LENGTH = (2, 100)
DESCRIPTION_LENGTH = (30, 5000)
LOCATION_LENGTH = (2, 100)
# Upper bound for search and location filter text (longer input returns 422).
SEARCH_TEXT_MAX_LENGTH = 200


class WorkMode(StrEnum):
    REMOTE = "Remote"
    HYBRID = "Hybrid"
    ON_SITE = "On-site"


class EmploymentType(StrEnum):
    FULL_TIME = "Full-time"
    PART_TIME = "Part-time"
    INTERNSHIP = "Internship"


class JobStatus(StrEnum):
    """Published jobs are public; closed jobs are visible only to their employer."""

    PUBLISHED = "Published"
    CLOSED = "Closed"


@dataclass(frozen=True, slots=True)
class JobDetails:
    """The six descriptive fields of a job posting."""

    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkMode
    employment_type: EmploymentType


@dataclass(frozen=True, slots=True)
class JobChanges:
    """A partial update of a job posting; ``None`` leaves a field unchanged."""

    title: str | None = None
    company_name: str | None = None
    description: str | None = None
    location: str | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None


@dataclass(frozen=True, slots=True)
class Job:
    """A job posting owned by one employer."""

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

    @property
    def is_published(self) -> bool:
        return self.status is JobStatus.PUBLISHED


@dataclass(frozen=True, slots=True)
class JobSearch:
    """Public search criteria; ``None`` means "no restriction". All must match."""

    text: str | None = None
    location: str | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None


class JobNotFoundError(NotFoundError):
    default_message = "The job posting was not found."


class EmployerRoleRequiredError(PermissionDeniedError):
    default_message = "Only employer accounts can manage job postings."


class NotJobOwnerError(PermissionDeniedError):
    default_message = "You can only manage your own job postings."
