"""Request and response bodies of the applications API (API layer, internal)."""

from datetime import datetime
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    HttpUrl,
    StringConstraints,
    TypeAdapter,
    ValidationError,
)

from applications.domain import (
    COVER_LETTER_LENGTH,
    RESUME_URL_MAX_LENGTH,
    Applicant,
    Application,
    ApplicationStatus,
    ApplicationSubmission,
    CandidateApplication,
)
from jobs.public import JobStatus

INVALID_RESUME_URL_MESSAGE = "Enter a valid absolute URL starting with http:// or https://."

_HTTP_URL = TypeAdapter(HttpUrl)


def _check_resume_url(value: str) -> str:
    """Accept absolute HTTP(S) URLs only; the URL is stored exactly as given (trimmed).

    The explicit ``http://``/``https://`` prefix rejects forms such as
    ``http:example.com`` that URL parsers repair, but that a browser would
    resolve relative to the current page when used as a link.
    """
    if not value.lower().startswith(("http://", "https://")) or any(
        character.isspace() for character in value
    ):
        raise ValueError(INVALID_RESUME_URL_MESSAGE)
    try:
        _HTTP_URL.validate_python(value)
    except ValidationError as error:
        raise ValueError(INVALID_RESUME_URL_MESSAGE) from error
    return value


CoverLetter = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=COVER_LETTER_LENGTH[0],
        max_length=COVER_LETTER_LENGTH[1],
    ),
]
ResumeUrl = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=RESUME_URL_MAX_LENGTH),
    AfterValidator(_check_resume_url),
]


class ApplicationCreateRequest(BaseModel):
    """An application; ``resume_url`` may be omitted or ``null``."""

    cover_letter: CoverLetter
    resume_url: ResumeUrl | None = None

    def to_submission(self) -> ApplicationSubmission:
        return ApplicationSubmission(cover_letter=self.cover_letter, resume_url=self.resume_url)


class ApplicationStatusUpdateRequest(BaseModel):
    status: ApplicationStatus


class ApplicationResponse(BaseModel):
    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_application(cls, application: Application) -> Self:
        return cls(
            id=application.id,
            job_id=application.job_id,
            candidate_id=application.candidate_id,
            cover_letter=application.cover_letter,
            resume_url=application.resume_url,
            status=application.status,
            created_at=application.created_at,
            updated_at=application.updated_at,
        )


class CandidateApplicationResponse(ApplicationResponse):
    """An item of the candidate's list: the application with its job.

    ``job_title`` is required by the SRS; ``company_name`` and ``job_status``
    let the candidate recognize the job and see whether it is still open.
    """

    job_title: str
    company_name: str
    job_status: JobStatus

    @classmethod
    def from_candidate_application(cls, item: CandidateApplication) -> Self:
        base = ApplicationResponse.from_application(item.application)
        return cls(
            **base.model_dump(),
            job_title=item.job.title,
            company_name=item.job.company_name,
            job_status=item.job.status,
        )


class ApplicantResponse(ApplicationResponse):
    """An item of a job's applicant list: the application with the candidate's email."""

    candidate_email: str

    @classmethod
    def from_applicant(cls, item: Applicant) -> Self:
        base = ApplicationResponse.from_application(item.application)
        return cls(**base.model_dump(), candidate_email=item.candidate_email)
