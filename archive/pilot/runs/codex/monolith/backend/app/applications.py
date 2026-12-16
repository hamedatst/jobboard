from datetime import datetime
from typing import Annotated, Literal

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, field_validator

from app.jobs import JobStatus, Text
from app.pagination import Page

ApplicationStatus = Literal["Submitted", "Reviewed", "Rejected"]


class Submission(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    cover_letter: Annotated[Text, Field(min_length=20, max_length=1000)]
    resume_url: AnyHttpUrl | None = None

    @field_validator("resume_url", mode="before")
    @classmethod
    def absolute_resume_url(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if not value:
                return None
            if not value.lower().startswith(("http://", "https://")):
                raise ValueError("Enter an absolute HTTP or HTTPS résumé URL")
        return value


class StatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: ApplicationStatus


class Application(BaseModel):
    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime


class TrackedApplication(Application):
    job_title: str
    job_status: JobStatus


class Applicant(Application):
    candidate_email: str


class ApplicantPage(Page[Applicant]):
    job_title: str
