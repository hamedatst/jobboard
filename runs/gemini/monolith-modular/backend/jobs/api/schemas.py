"""HTTP request and response schemas for the `jobs` module."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, Field, model_validator

from jobs.service.types import EmploymentType, JobRecord, JobStatus, WorkMode


def _strip_string(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


TrimmedStr = Annotated[str, BeforeValidator(_strip_string)]


class JobCreateRequest(BaseModel):
    """Payload accepted by POST /api/jobs."""

    title: TrimmedStr = Field(min_length=3, max_length=120)
    company_name: TrimmedStr = Field(min_length=2, max_length=100)
    description: TrimmedStr = Field(min_length=30, max_length=5000)
    location: TrimmedStr = Field(min_length=2, max_length=100)
    work_mode: WorkMode
    employment_type: EmploymentType


class JobUpdateRequest(BaseModel):
    """Payload accepted by PATCH /api/jobs/{id}."""

    title: TrimmedStr | None = Field(default=None, min_length=3, max_length=120)
    company_name: TrimmedStr | None = Field(default=None, min_length=2, max_length=100)
    description: TrimmedStr | None = Field(default=None, min_length=30, max_length=5000)
    location: TrimmedStr | None = Field(default=None, min_length=2, max_length=100)
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "JobUpdateRequest":
        """Reject explicitly supplied null values for non-nullable job fields."""
        for field_name in self.model_fields_set:
            if getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self


class JobResponse(BaseModel):
    """Job resource returned by job endpoints."""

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
    def from_record(cls, record: JobRecord) -> "JobResponse":
        """Build an API response model from an internal JobRecord projection."""
        return cls(
            id=record.id,
            employer_id=record.employer_id,
            title=record.title,
            company_name=record.company_name,
            description=record.description,
            location=record.location,
            work_mode=record.work_mode,
            employment_type=record.employment_type,
            status=record.status,
            created_at=record.created_at,
            updated_at=record.updated_at,
        )
