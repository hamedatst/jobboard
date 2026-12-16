"""Job posting values used between the API, service, and data access layers."""

from dataclasses import dataclass

from app.domain.enums import EmploymentType, JobStatus, WorkMode

# Field lengths from the SRS (the database column limits match the maxima).
TITLE_LENGTH = (3, 120)
COMPANY_NAME_LENGTH = (2, 100)
DESCRIPTION_LENGTH = (30, 5000)
LOCATION_LENGTH = (2, 100)

# Fields an employer may change on an existing job.
EDITABLE_JOB_FIELDS = frozenset(
    {"title", "company_name", "description", "location", "work_mode", "employment_type", "status"}
)


@dataclass(frozen=True, slots=True)
class JobDraft:
    """The descriptive fields of a new job; the status starts as Published."""

    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkMode
    employment_type: EmploymentType


@dataclass(frozen=True, slots=True)
class JobSearchCriteria:
    """Public search filters; ``None`` means "do not filter"."""

    text: str | None = None
    location: str | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None


JobChanges = dict[str, str | WorkMode | EmploymentType | JobStatus]
