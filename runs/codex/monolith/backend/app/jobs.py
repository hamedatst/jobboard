"""Job request and response types shared by the monolith's layers."""

from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    PositiveInt,
    StringConstraints,
    model_validator,
)

WorkMode = Literal["Remote", "Hybrid", "On-site"]
EmploymentType = Literal["Full-time", "Part-time", "Internship"]
Status = Literal["Published", "Closed"]

# PostgreSQL text cannot contain NUL. Measure lengths after trimming the outer whitespace.
Text = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[^\x00]*$")]
Title = Annotated[Text, Field(min_length=3, max_length=120)]
ShortText = Annotated[Text, Field(min_length=2, max_length=100)]
Description = Annotated[Text, Field(min_length=30, max_length=5000)]


class JobCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Title
    company_name: ShortText
    description: Description
    location: ShortText
    work_mode: WorkMode
    employment_type: EmploymentType


class JobUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Title | None = None
    company_name: ShortText | None = None
    description: Description | None = None
    location: ShortText | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: Status | None = None

    @model_validator(mode="after")
    def nonempty_changes(self) -> Self:
        if not self.model_fields_set or any(
            getattr(self, field) is None for field in self.model_fields_set
        ):
            raise ValueError("Provide at least one editable field with a value")
        return self


class Job(BaseModel):
    id: int
    employer_id: int
    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkMode
    employment_type: EmploymentType
    status: Status
    created_at: datetime
    updated_at: datetime


class Pagination(BaseModel):
    page: PositiveInt = 1
    page_size: PositiveInt = 10


class Search(Pagination):
    q: Text = ""
    location: Text = ""
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None


class JobPage(Pagination):
    items: list[Job]
    total: int
