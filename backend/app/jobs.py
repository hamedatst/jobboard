from datetime import datetime
from typing import Annotated, Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

WorkMode = Literal["Remote", "Hybrid", "On-site"]
EmploymentType = Literal["Full-time", "Part-time", "Internship"]
JobStatus = Literal["Published", "Closed"]
Text = Annotated[str, StringConstraints(pattern=r"^[^\x00]*$")]
Title = Annotated[Text, Field(min_length=3, max_length=120)]
Name = Annotated[Text, Field(min_length=2, max_length=100)]
Description = Annotated[Text, Field(min_length=30, max_length=5000)]


class JobFields(BaseModel):
    title: Title
    company_name: Name
    description: Description
    location: Name
    work_mode: WorkMode
    employment_type: EmploymentType


class JobCreate(JobFields):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    status: JobStatus = "Published"


class JobPatch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: Title | None = None
    company_name: Name | None = None
    description: Description | None = None
    location: Name | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None

    @model_validator(mode="after")
    def check_changes(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update")
        if any(getattr(self, field) is None for field in self.model_fields_set):
            raise ValueError("Job fields cannot be null")
        return self


class Job(JobFields):
    id: int
    employer_id: int
    status: JobStatus
    created_at: datetime
    updated_at: datetime


class PageQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    page: int = Field(default=1, ge=1, le=2**31 - 1)
    page_size: int = Field(default=10, ge=1, le=100)
    sort: Literal["newest", "oldest"] = "newest"


class JobSearch(PageQuery):
    q: Text = ""
    location: Text = ""
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None

    @field_validator("work_mode", "employment_type", mode="before")
    @classmethod
    def normalize_filter(cls, value, info):
        choices = get_args(WorkMode if info.field_name == "work_mode" else EmploymentType)
        if isinstance(value, str):
            if not value.strip():
                return None
            return next((choice for choice in choices if choice.lower() == value.strip().lower()), value)
        return value


class JobPage(BaseModel):
    items: list[Job]
    page: int
    page_size: int
    total: int
    total_pages: int
