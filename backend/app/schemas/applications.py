"""Request and response contracts of the application endpoints."""

from datetime import datetime
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, ConfigDict, HttpUrl, StringConstraints, TypeAdapter

from app.db.models.application import RESUME_URL_MAX_LENGTH
from app.domain.applications import COVER_LETTER_LENGTH, ApplicationDraft
from app.domain.enums import ApplicationStatus, JobStatus

_HTTP_URL = TypeAdapter(HttpUrl)


def _check_resume_url(value: str) -> str:
    """Accept only absolute HTTP(S) URLs with a host; keep the URL exactly as submitted.

    Pydantic's ``HttpUrl`` checks the syntax (host, port, characters), but it would also
    normalise the URL, e.g. add a trailing slash, so the original text is what is stored.
    """
    if any(character.isspace() or not character.isprintable() for character in value):
        raise ValueError("The résumé URL must not contain spaces or control characters.")
    parts = urlsplit(value)
    if parts.scheme.lower() not in {"http", "https"} or not parts.hostname:
        raise ValueError("The résumé URL must be an absolute http:// or https:// address.")
    _HTTP_URL.validate_python(value)
    return value


CoverLetter = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=COVER_LETTER_LENGTH[0], max_length=COVER_LETTER_LENGTH[1]
    ),
]
ResumeUrl = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=RESUME_URL_MAX_LENGTH),
    AfterValidator(_check_resume_url),
]


class ApplicationCreateRequest(BaseModel):
    cover_letter: CoverLetter
    resume_url: ResumeUrl | None = None

    def to_draft(self) -> ApplicationDraft:
        return ApplicationDraft(cover_letter=self.cover_letter, resume_url=self.resume_url)


class ApplicationStatusUpdateRequest(BaseModel):
    status: ApplicationStatus


class ApplicationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime


class CandidateApplicationResponse(ApplicationResponse):
    """A candidate's application with the job's title, company, and status."""

    job_title: str
    job_company_name: str
    job_status: JobStatus


class JobApplicantResponse(ApplicationResponse):
    """An application to the employer's job with the applicant's email address."""

    candidate_email: str


class CandidateApplicationListResponse(BaseModel):
    items: list[CandidateApplicationResponse]
    page: int
    page_size: int
    total: int


class JobApplicantListResponse(BaseModel):
    items: list[JobApplicantResponse]
    page: int
    page_size: int
    total: int
