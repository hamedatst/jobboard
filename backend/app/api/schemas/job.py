"""Request and response schemas for job postings and search."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, field_validator, model_validator

WorkModeLiteral = Literal["Remote", "Hybrid", "On-site"]
EmploymentTypeLiteral = Literal["Full-time", "Part-time", "Internship"]
JobStatusLiteral = Literal["Published", "Closed"]


def _validate_trimmed_text(value: str, *, min_len: int, max_len: int, label: str) -> str:
    trimmed = value.strip()
    if len(trimmed) < min_len:
        raise ValueError(f"{label} must contain at least {min_len} characters.")
    if len(trimmed) > max_len:
        raise ValueError(f"{label} must contain at most {max_len} characters.")
    return trimmed


class JobCreateRequest(BaseModel):
    """Payload accepted by POST /api/jobs."""

    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkModeLiteral
    employment_type: EmploymentTypeLiteral

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _validate_trimmed_text(value, min_len=3, max_len=120, label="Title")

    @field_validator("company_name")
    @classmethod
    def validate_company_name(cls, value: str) -> str:
        return _validate_trimmed_text(value, min_len=2, max_len=100, label="Company name")

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        return _validate_trimmed_text(value, min_len=30, max_len=5000, label="Description")

    @field_validator("location")
    @classmethod
    def validate_location(cls, value: str) -> str:
        return _validate_trimmed_text(value, min_len=2, max_len=100, label="Location")


class JobUpdateRequest(BaseModel):
    """Payload accepted by PATCH /api/jobs/{id}."""

    title: str | None = None
    company_name: str | None = None
    description: str | None = None
    location: str | None = None
    work_mode: WorkModeLiteral | None = None
    employment_type: EmploymentTypeLiteral | None = None
    status: JobStatusLiteral | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_trimmed_text(value, min_len=3, max_len=120, label="Title")

    @field_validator("company_name")
    @classmethod
    def validate_company_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_trimmed_text(value, min_len=2, max_len=100, label="Company name")

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_trimmed_text(value, min_len=30, max_len=5000, label="Description")

    @field_validator("location")
    @classmethod
    def validate_location(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_trimmed_text(value, min_len=2, max_len=100, label="Location")

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "JobUpdateRequest":
        for field_name in self.model_fields_set:
            if getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self

    def to_update_dict(self) -> dict[str, str]:
        """Return only the explicitly supplied non-null fields."""
        return {
            field_name: getattr(self, field_name)
            for field_name in self.model_fields_set
            if getattr(self, field_name) is not None
        }


class JobResponse(BaseModel):
    """Public representation of a job resource."""

    id: int
    employer_id: int
    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkModeLiteral
    employment_type: EmploymentTypeLiteral
    status: JobStatusLiteral
    created_at: datetime
    updated_at: datetime


class JobListResponse(BaseModel):
    """Paginated list response for public and employer job listings."""

    items: list[JobResponse]
    page: int
    page_size: int
    total: int
