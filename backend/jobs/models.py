from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from shared.job_events import EmploymentType, Job, JobStatus, WorkMode

Title = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=3, max_length=120, pattern=r"^[^\x00]*$"
    ),
]
ShortText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=2, max_length=100, pattern=r"^[^\x00]*$"
    ),
]
Description = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=30, max_length=5000, pattern=r"^[^\x00]*$"
    ),
]


class CreateJob(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Title
    company_name: ShortText
    description: Description
    location: ShortText
    work_mode: WorkMode
    employment_type: EmploymentType


class PatchJob(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Title | None = None
    company_name: ShortText | None = None
    description: Description | None = None
    location: ShortText | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    status: JobStatus | None = None

    @model_validator(mode="after")
    def supplied_fields(self):
        if not self.model_fields_set or any(
            getattr(self, key) is None for key in self.model_fields_set
        ):
            raise ValueError("Supply at least one editable field, with a value")
        return self


class Pagination(BaseModel):
    page: int = Field(default=1, gt=0)
    page_size: int = Field(default=10, gt=0)


class Search(Pagination):
    q: str = Field(default="", pattern=r"^[^\x00]*$")
    location: str = Field(default="", pattern=r"^[^\x00]*$")
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None


class JobPage(Pagination):
    total: int
    items: list[Job]


class StoredJob(Job):
    revision: int
