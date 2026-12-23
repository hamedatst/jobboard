"""HTTP schemas of the application endpoints (SRS "Application resources")."""

from __future__ import annotations

from typing import Annotated, Any

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    TypeAdapter,
    ValidationError,
)

from app.clock import as_utc
from app.db.models import Application
from app.domain import (
    COVER_LETTER_LENGTH,
    DEFAULT_PAGE_SIZE,
    MAX_PAGE,
    MAX_PAGE_SIZE,
    RESUME_URL_MAX_LENGTH,
    ApplicationStatus,
    ApplicationSubmission,
    JobStatus,
    PageRequest,
)
from app.repositories.applications import ApplicationWithCandidate, ApplicationWithJob

# Identifiers are positive and within PostgreSQL BIGINT, so out-of-range ids fail with 422.
MAX_ID = 2**63 - 1

_HTTP_URL: TypeAdapter[HttpUrl] = TypeAdapter(HttpUrl)


def _reject_nul(value: str) -> str:
    """PostgreSQL text cannot store NUL characters; reject them as invalid input (422)."""
    if "\x00" in value:
        raise ValueError("must not contain NUL characters")
    return value


def _validate_resume_url(value: str) -> str:
    """Accept only absolute ``http://`` or ``https://`` URLs with a valid host.

    The URL is stored as submitted (after trimming), so it is shown exactly as entered.
    Whitespace and control characters are rejected rather than silently encoded.
    """
    if not value.lower().startswith(("http://", "https://")) or any(
        character.isspace() or not character.isprintable() for character in value
    ):
        raise ValueError("must be an absolute http or https URL")
    try:
        _HTTP_URL.validate_python(value)
    except ValidationError:
        raise ValueError("must be an absolute http or https URL") from None
    return value


# The cover letter is trimmed before its length is checked, so blank letters fail.
CoverLetter = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=COVER_LETTER_LENGTH[0], max_length=COVER_LETTER_LENGTH[1]
    ),
    AfterValidator(_reject_nul),
]
ResumeUrl = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=RESUME_URL_MAX_LENGTH),
    AfterValidator(_validate_resume_url),
]


class ApplicationCreateRequest(BaseModel):
    """A cover letter and an optional résumé link (omitted or ``null`` means none)."""

    cover_letter: CoverLetter
    resume_url: ResumeUrl | None = None

    def to_submission(self) -> ApplicationSubmission:
        return ApplicationSubmission(cover_letter=self.cover_letter, resume_url=self.resume_url)


class ApplicationStatusUpdateRequest(BaseModel):
    status: ApplicationStatus


def _blank_to_none(value: object) -> object:
    """Treat empty query parameters (``?job_id=``) as absent."""
    if isinstance(value, str) and not value.strip():
        return None
    return value


class PageParams(BaseModel):
    """``page`` (from 1) and ``page_size``; out-of-range values are rejected with HTTP 422."""

    model_config = ConfigDict(extra="ignore")

    page: int = Field(default=1, ge=1, le=MAX_PAGE)
    page_size: int = Field(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)

    def to_page_request(self) -> PageRequest:
        return PageRequest(page=self.page, page_size=self.page_size)


class OwnApplicationsParams(PageParams):
    """Pagination, plus an optional ``job_id`` to find the caller's application to one job."""

    job_id: Annotated[int | None, Field(ge=1, le=MAX_ID), BeforeValidator(_blank_to_none)] = None


def _application_fields(application: Application) -> dict[str, Any]:
    return {
        "id": application.id,
        "job_id": application.job_id,
        "candidate_id": application.candidate_id,
        "cover_letter": application.cover_letter,
        "resume_url": application.resume_url,
        "status": ApplicationStatus(application.status),
        "created_at": as_utc(application.created_at),
        "updated_at": as_utc(application.updated_at),
    }


class ApplicationResponse(BaseModel):
    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: AwareDatetime
    updated_at: AwareDatetime

    @classmethod
    def from_application(cls, application: Application) -> ApplicationResponse:
        return cls(**_application_fields(application))


class CandidateApplicationResponse(ApplicationResponse):
    """An application in the candidate's own listing, with the job it is for."""

    job_title: str
    company_name: str
    job_status: JobStatus

    @classmethod
    def from_row(cls, row: ApplicationWithJob) -> CandidateApplicationResponse:
        return cls(
            **_application_fields(row.application),
            job_title=row.job.title,
            company_name=row.job.company_name,
            job_status=JobStatus(row.job.status),
        )


class ApplicantResponse(ApplicationResponse):
    """An application in an employer's applicant listing.

    ``candidate_email`` is ``null`` only while the candidate's account has not reached this
    service's read model yet (see the README section "Eventual consistency").
    """

    candidate_email: str | None

    @classmethod
    def from_row(cls, row: ApplicationWithCandidate) -> ApplicantResponse:
        return cls(**_application_fields(row.application), candidate_email=row.candidate_email)


class CandidateApplicationPageResponse(BaseModel):
    """A page of the candidate's applications; ``total`` counts all of them."""

    items: list[CandidateApplicationResponse]
    page: int
    page_size: int
    total: int


class ApplicantPageResponse(BaseModel):
    """A page of a job's applications; ``total`` counts all of them."""

    items: list[ApplicantResponse]
    page: int
    page_size: int
    total: int
