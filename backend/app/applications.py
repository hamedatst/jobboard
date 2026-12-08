"""Application input and response models."""

import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, field_validator

from app.jobs import Pagination, Text

ApplicationStatus = Literal["Submitted", "Reviewed", "Rejected"]


class Submission(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cover_letter: Annotated[Text, Field(min_length=20, max_length=1000)]
    resume_url: str | None = None

    @field_validator("resume_url")
    @classmethod
    def absolute_http_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        # Reject relative and malformed URLs before the URL parser can repair them.
        if not re.match(r"^https?://[^/?#]", value, re.IGNORECASE) or re.search(
            r"[\s\x00-\x1f\x7f\\<>\"{}|`^]|%(?![0-9a-fA-F]{2})", value
        ):
            raise ValueError("An absolute HTTP or HTTPS URL is required")
        host = AnyHttpUrl(value).host
        if not host or host.startswith(".") or ".." in host:
            raise ValueError("A valid host is required")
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


class CandidateApplication(Application):
    job_title: str


class Applicant(Application):
    candidate_email: str


class CandidatePage(Pagination):
    items: list[CandidateApplication]
    total: int


class ApplicantPage(Pagination):
    job_title: str
    items: list[Applicant]
    total: int
