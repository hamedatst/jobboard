import re
from enum import StrEnum

from pydantic import (
    AnyHttpUrl,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)

from shared.pagination import Page


class Status(StrEnum):
    SUBMITTED = "Submitted"
    REVIEWED = "Reviewed"
    REJECTED = "Rejected"


class Submission(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    cover_letter: str = Field(min_length=20, max_length=1000, pattern=r"^[^\x00]*$")
    resume_url: str | None = None

    @field_validator("resume_url")
    @classmethod
    def absolute_http_url(cls, value: str | None) -> str | None:
        if value is not None:
            if not re.match(r"^https?://[^/?#]", value, re.IGNORECASE) or re.search(
                r"[\s\\\x00-\x1f\x7f]|%(?![\da-fA-F]{2})", value
            ):
                raise ValueError("Enter an absolute HTTP or HTTPS URL.")
            AnyHttpUrl(value)
        return value


class StatusChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Status


class Application(BaseModel):
    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: Status
    created_at: AwareDatetime
    updated_at: AwareDatetime


class CandidateApplication(Application):
    job_title: str


class Applicant(Application):
    candidate_email: str


class ApplicantPage(Page[Applicant]):
    job_title: str
