"""Application values used between the API, service, and data access layers."""

from dataclasses import dataclass

from app.db.models import Application
from app.domain.enums import JobStatus

# Cover letter length from the SRS (the database column limit matches the maximum).
COVER_LETTER_LENGTH = (20, 1000)


@dataclass(frozen=True, slots=True)
class ApplicationDraft:
    """What a candidate submits; the status starts as Submitted."""

    cover_letter: str
    resume_url: str | None


@dataclass(frozen=True, slots=True)
class CandidateApplication:
    """A candidate's application with the job it belongs to, for the candidate's dashboard."""

    application: Application
    job_title: str
    job_company_name: str
    job_status: JobStatus


@dataclass(frozen=True, slots=True)
class JobApplicant:
    """An application to an employer's job with the applicant's email address."""

    application: Application
    candidate_email: str
