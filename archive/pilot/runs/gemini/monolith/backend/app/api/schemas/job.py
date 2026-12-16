"""Pydantic request and response schemas for job endpoints."""

from typing import Annotated, Any, Self

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

from app.api.schemas.common import UtcDateTime
from app.db.models import EmploymentType, JobStatus, WorkMode


def _strip_string(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip()
    return value


JobTitleStr = Annotated[str, BeforeValidator(_strip_string), Field(min_length=3, max_length=120)]
CompanyNameStr = Annotated[str, BeforeValidator(_strip_string), Field(min_length=2, max_length=100)]
JobDescriptionStr = Annotated[
    str, BeforeValidator(_strip_string), Field(min_length=30, max_length=5000)
]
JobLocationStr = Annotated[str, BeforeValidator(_strip_string), Field(min_length=2, max_length=100)]


class JobCreateRequest(BaseModel):
    """Payload accepted by POST /api/jobs."""

    title: JobTitleStr
    company_name: CompanyNameStr
    description: JobDescriptionStr
    location: JobLocationStr
    work_mode: WorkMode
    employment_type: EmploymentType


class JobUpdateRequest(BaseModel):
    """Payload accepted by PATCH /api/jobs/{id}."""

    title: JobTitleStr | None = None
    company_name: CompanyNameStr | None = None
    description: JobDescriptionStr | None = None
    location: JobLocationStr | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None

    @model_validator(mode="after")
    def reject_explicit_null_fields(self) -> Self:
        """Reject explicit null values for non-nullable job fields."""
        for field_name in self.model_fields_set:
            if getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self


class JobResponse(BaseModel):
    """Public and employer job representation."""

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
    created_at: UtcDateTime
    updated_at: UtcDateTime


class JobListResponse(BaseModel):
    """Paginated job listing payload."""

    items: list[JobResponse]
    page: int
    page_size: int
    total: int
