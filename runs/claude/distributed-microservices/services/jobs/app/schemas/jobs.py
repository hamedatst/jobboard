"""HTTP schemas of the job endpoints (SRS "Job resources" and "Search and pagination")."""

from __future__ import annotations

from typing import Annotated, Any, Self

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.clock import as_utc
from app.db.models import Job
from app.domain import (
    COMPANY_NAME_LENGTH,
    DEFAULT_PAGE_SIZE,
    DESCRIPTION_LENGTH,
    LOCATION_LENGTH,
    MAX_FILTER_LENGTH,
    MAX_PAGE,
    MAX_PAGE_SIZE,
    TITLE_LENGTH,
    EmploymentType,
    JobFields,
    JobFilters,
    JobStatus,
    PageRequest,
    WorkMode,
)


def _reject_nul(value: str) -> str:
    """PostgreSQL text cannot store NUL characters; reject them as invalid input (422)."""
    if "\x00" in value:
        raise ValueError("must not contain NUL characters")
    return value


NoNul = AfterValidator(_reject_nul)

# Required text fields are trimmed before their length is checked, so blank values fail.
Title = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=TITLE_LENGTH[0], max_length=TITLE_LENGTH[1]
    ),
    NoNul,
]
CompanyName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=COMPANY_NAME_LENGTH[0], max_length=COMPANY_NAME_LENGTH[1]
    ),
    NoNul,
]
Description = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=DESCRIPTION_LENGTH[0], max_length=DESCRIPTION_LENGTH[1]
    ),
    NoNul,
]
Location = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=LOCATION_LENGTH[0], max_length=LOCATION_LENGTH[1]
    ),
    NoNul,
]


class JobCreateRequest(BaseModel):
    """The six descriptive fields; new jobs are always published."""

    title: Title
    company_name: CompanyName
    description: Description
    location: Location
    work_mode: WorkMode
    employment_type: EmploymentType

    def to_fields(self) -> JobFields:
        return JobFields(
            title=self.title,
            company_name=self.company_name,
            description=self.description,
            location=self.location,
            work_mode=self.work_mode,
            employment_type=self.employment_type,
        )


class JobUpdateRequest(BaseModel):
    """Partial update: only the supplied fields change. ``null`` is not a valid value."""

    title: Title | None = None
    company_name: CompanyName | None = None
    description: Description | None = None
    location: Location | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None

    @model_validator(mode="after")
    def _reject_nulls(self) -> Self:
        for name in self.model_fields_set:
            if getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self

    def changes(self) -> dict[str, Any]:
        """The supplied fields and their new values."""
        return {name: getattr(self, name) for name in self.model_fields_set}


def _blank_to_none(value: object) -> object:
    """Treat empty query parameters (``?work_mode=``) as absent, as HTML forms send them."""
    if isinstance(value, str) and not value.strip():
        return None
    return value


# Free-text filters: blank means "no filter"; otherwise trimmed and limited to 200 characters.
OptionalText = Annotated[
    Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_FILTER_LENGTH), NoNul]
    | None,
    BeforeValidator(_blank_to_none),
]


class PageParams(BaseModel):
    """``page`` (from 1) and ``page_size``; out-of-range values are rejected with HTTP 422."""

    model_config = ConfigDict(extra="ignore")

    page: int = Field(default=1, ge=1, le=MAX_PAGE)
    page_size: int = Field(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)

    def to_page_request(self) -> PageRequest:
        return PageRequest(page=self.page, page_size=self.page_size)


class JobSearchParams(PageParams):
    q: OptionalText = None
    location: OptionalText = None
    work_mode: Annotated[WorkMode | None, BeforeValidator(_blank_to_none)] = None
    employment_type: Annotated[EmploymentType | None, BeforeValidator(_blank_to_none)] = None

    def to_filters(self) -> JobFilters:
        return JobFilters(
            query=self.q,
            location=self.location,
            work_mode=self.work_mode,
            employment_type=self.employment_type,
        )


class JobResponse(BaseModel):
    id: int
    employer_id: int
    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkMode
    employment_type: EmploymentType
    status: JobStatus
    created_at: AwareDatetime
    updated_at: AwareDatetime

    @classmethod
    def from_job(cls, job: Job) -> JobResponse:
        return cls(
            id=job.id,
            employer_id=job.employer_id,
            title=job.title,
            company_name=job.company_name,
            description=job.description,
            location=job.location,
            work_mode=WorkMode(job.work_mode),
            employment_type=EmploymentType(job.employment_type),
            status=JobStatus(job.status),
            created_at=as_utc(job.created_at),
            updated_at=as_utc(job.updated_at),
        )


class JobPageResponse(BaseModel):
    """A page of jobs: ``total`` counts all matching jobs before pagination."""

    items: list[JobResponse]
    page: int
    page_size: int
    total: int
