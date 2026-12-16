from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.db.models import Job

WorkMode = Literal["Remote", "Hybrid", "On-site"]
EmploymentType = Literal["Full-time", "Part-time", "Internship"]
JobStatus = Literal["Published", "Closed"]

TitleStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=120)]
CompanyNameStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)
]
DescriptionStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=30, max_length=5000)
]
LocationStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)
]


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class JobCreateRequest(BaseModel):
    title: TitleStr
    company_name: CompanyNameStr
    description: DescriptionStr
    location: LocationStr
    work_mode: WorkMode
    employment_type: EmploymentType


class JobUpdateRequest(BaseModel):
    title: TitleStr | None = None
    company_name: CompanyNameStr | None = None
    description: DescriptionStr | None = None
    location: LocationStr | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None

    @model_validator(mode="after")
    def reject_explicit_null_fields(self) -> "JobUpdateRequest":
        for field_name in self.model_fields_set:
            if getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self

    def to_updates(self) -> dict[str, Any]:
        return {field: getattr(self, field) for field in self.model_fields_set}


class JobResponse(BaseModel):
    id: str
    employer_id: str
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
            id=str(job.id),
            employer_id=str(job.employer_id),
            title=job.title,
            company_name=job.company_name,
            description=job.description,
            location=job.location,
            work_mode=job.work_mode,  # type: ignore[arg-type]
            employment_type=job.employment_type,  # type: ignore[arg-type]
            status=job.status,  # type: ignore[arg-type]
            created_at=_ensure_utc(job.created_at),
            updated_at=_ensure_utc(job.updated_at),
        )


class JobListResponse(BaseModel):
    items: list[JobResponse]
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total: int = Field(..., ge=0)
