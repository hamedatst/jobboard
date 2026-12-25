from enum import StrEnum
from typing import Annotated, Self

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator


class WorkMode(StrEnum):
    REMOTE = "Remote"
    HYBRID = "Hybrid"
    ON_SITE = "On-site"


class EmploymentType(StrEnum):
    FULL_TIME = "Full-time"
    PART_TIME = "Part-time"
    INTERNSHIP = "Internship"


class Status(StrEnum):
    PUBLISHED = "Published"
    CLOSED = "Closed"


Title = Annotated[str, Field(min_length=3, max_length=120, pattern=r"^[^\x00]*$")]
ShortText = Annotated[str, Field(min_length=2, max_length=100, pattern=r"^[^\x00]*$")]
Description = Annotated[
    str, Field(min_length=30, max_length=5000, pattern=r"^[^\x00]*$")
]


class JobFields(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: Title
    company_name: ShortText
    description: Description
    location: ShortText
    work_mode: WorkMode
    employment_type: EmploymentType


class JobUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: Title | None = None
    company_name: ShortText | None = None
    description: Description | None = None
    location: ShortText | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: Status | None = None

    @model_validator(mode="after")
    def require_changes(self) -> Self:
        changes = self.model_dump(exclude_unset=True)
        if not changes or None in changes.values():
            raise ValueError("Supply at least one editable field with a value.")
        return self


class Job(JobFields):
    id: int
    employer_id: int
    status: Status
    created_at: AwareDatetime
    updated_at: AwareDatetime


class JobPage(BaseModel):
    items: list[Job]
    page: int
    page_size: int
    total: int


class Pagination(BaseModel):
    page: int = Field(default=1, gt=0)
    page_size: int = Field(default=10, gt=0)


class Search(Pagination):
    q: str = Field(default="", pattern=r"^[^\x00]*$")
    location: str = Field(default="", pattern=r"^[^\x00]*$")
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
