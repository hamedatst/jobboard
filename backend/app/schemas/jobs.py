"""Request and response contracts of the job endpoints."""

from datetime import datetime
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator

from app.domain.enums import EmploymentType, JobStatus, WorkMode
from app.domain.jobs import (
    COMPANY_NAME_LENGTH,
    DESCRIPTION_LENGTH,
    LOCATION_LENGTH,
    TITLE_LENGTH,
    JobChanges,
    JobDraft,
)


def _text(bounds: tuple[int, int]) -> StringConstraints:
    # Surrounding whitespace is ignored and does not count towards the length.
    return StringConstraints(strip_whitespace=True, min_length=bounds[0], max_length=bounds[1])


Title = Annotated[str, _text(TITLE_LENGTH)]
CompanyName = Annotated[str, _text(COMPANY_NAME_LENGTH)]
Description = Annotated[str, _text(DESCRIPTION_LENGTH)]
Location = Annotated[str, _text(LOCATION_LENGTH)]


class JobCreateRequest(BaseModel):
    title: Title
    company_name: CompanyName
    description: Description
    location: Location
    work_mode: WorkMode
    employment_type: EmploymentType

    def to_draft(self) -> JobDraft:
        return JobDraft(**self.model_dump())


class JobUpdateRequest(BaseModel):
    """Partial update: only the fields present are changed. ``status`` closes or reopens."""

    title: Title | None = None
    company_name: CompanyName | None = None
    description: Description | None = None
    location: Location | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None

    @model_validator(mode="after")
    def _require_non_null_changes(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        null_fields = sorted(name for name in self.model_fields_set if getattr(self, name) is None)
        if null_fields:
            raise ValueError(f"Fields cannot be null: {', '.join(null_fields)}.")
        return self

    def to_changes(self) -> JobChanges:
        return {name: getattr(self, name) for name in self.model_fields_set}


class JobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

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


class JobListResponse(BaseModel):
    items: list[JobResponse]
    page: int
    page_size: int
    total: int
