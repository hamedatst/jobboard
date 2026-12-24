import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AnyHttpUrl,
    BaseModel,
    ConfigDict,
    StringConstraints,
    TypeAdapter,
    field_validator,
)

from shared.pagination import Page

Status = Literal["Submitted", "Reviewed", "Rejected"]
http_url = TypeAdapter(AnyHttpUrl)


class Submission(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cover_letter: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=20, max_length=1000, pattern=r"^[^\x00]*$"
        ),
    ]
    resume_url: str | None = None

    @field_validator("resume_url")
    @classmethod
    def absolute_http(cls, value: str | None):
        if value is not None:
            # URL parsers can repair missing authorities and backslashes. Require
            # an explicit authority and keep the original spelling of a valid URL.
            if not re.match(r"https?://[^/?#]", value, re.IGNORECASE) or re.search(
                r"[\s\\\x00-\x1f\x7f]|%(?![0-9a-fA-F]{2})", value
            ):
                raise ValueError("Use an absolute HTTP or HTTPS URL")
            http_url.validate_python(value)
        return value


class StatusChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Status


class Application(BaseModel):
    id: UUID
    job_id: UUID
    candidate_id: UUID
    cover_letter: str
    resume_url: str | None
    status: Status
    created_at: datetime
    updated_at: datetime


class TrackedApplication(Application):
    job_title: str


class Applicant(Application):
    candidate_email: str


class ApplicantPage(Page[Applicant]):
    job_title: str
