"""Request and response bodies of the jobs API (API layer, internal)."""

from datetime import datetime
from typing import Annotated, Any, Self

from pydantic import BaseModel, BeforeValidator, StringConstraints, field_validator, model_validator

from jobs.domain import (
    COMPANY_NAME_LENGTH,
    DESCRIPTION_LENGTH,
    LOCATION_LENGTH,
    SEARCH_TEXT_MAX_LENGTH,
    TITLE_LENGTH,
    EmploymentType,
    Job,
    JobChanges,
    JobDetails,
    JobStatus,
    WorkMode,
)


def _text(length: tuple[int, int]) -> StringConstraints:
    """Text trimmed of surrounding whitespace, then checked against ``length``."""
    return StringConstraints(strip_whitespace=True, min_length=length[0], max_length=length[1])


Title = Annotated[str, _text(TITLE_LENGTH)]
CompanyName = Annotated[str, _text(COMPANY_NAME_LENGTH)]
Description = Annotated[str, _text(DESCRIPTION_LENGTH)]
Location = Annotated[str, _text(LOCATION_LENGTH)]


def _blank_to_none(value: Any) -> Any:
    """Treat an empty query parameter (e.g. ``?work_mode=``) as not given."""
    if isinstance(value, str) and not value.strip():
        return None
    return value


SearchText = Annotated[
    Annotated[str, StringConstraints(strip_whitespace=True, max_length=SEARCH_TEXT_MAX_LENGTH)]
    | None,
    BeforeValidator(_blank_to_none),
]
WorkModeFilter = Annotated[WorkMode | None, BeforeValidator(_blank_to_none)]
EmploymentTypeFilter = Annotated[EmploymentType | None, BeforeValidator(_blank_to_none)]


class JobCreateRequest(BaseModel):
    title: Title
    company_name: CompanyName
    description: Description
    location: Location
    work_mode: WorkMode
    employment_type: EmploymentType
    status: JobStatus = JobStatus.PUBLISHED

    def to_details(self) -> JobDetails:
        return JobDetails(
            title=self.title,
            company_name=self.company_name,
            description=self.description,
            location=self.location,
            work_mode=self.work_mode,
            employment_type=self.employment_type,
        )


class JobUpdateRequest(BaseModel):
    """Partial update: only the supplied fields change; ``null`` is not a value."""

    title: Title | None = None
    company_name: CompanyName | None = None
    description: Description | None = None
    location: Location | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None

    @field_validator("*", mode="before")
    @classmethod
    def _reject_null(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("This field cannot be empty.")
        return value

    @model_validator(mode="after")
    def _require_a_field(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self

    def to_changes(self) -> JobChanges:
        return JobChanges(
            title=self.title,
            company_name=self.company_name,
            description=self.description,
            location=self.location,
            work_mode=self.work_mode,
            employment_type=self.employment_type,
            status=self.status,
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
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_job(cls, job: Job) -> "JobResponse":
        return cls(
            id=job.id,
            employer_id=job.employer_id,
            title=job.title,
            company_name=job.company_name,
            description=job.description,
            location=job.location,
            work_mode=job.work_mode,
            employment_type=job.employment_type,
            status=job.status,
            created_at=job.created_at,
            updated_at=job.updated_at,
        )
