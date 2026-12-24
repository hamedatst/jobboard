"""Domain types, rules and errors of the applications module."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from jobs.public import JobStatus
from shared.errors import ConflictError, NotFoundError, PermissionDeniedError

# Cover letter length in characters, after removing surrounding whitespace (SRS).
COVER_LETTER_LENGTH = (20, 1000)
# Upper bound for résumé URLs (common browser and server limit).
RESUME_URL_MAX_LENGTH = 2048


class ApplicationStatus(StrEnum):
    """New applications are submitted; the job's employer may change the status."""

    SUBMITTED = "Submitted"
    REVIEWED = "Reviewed"
    REJECTED = "Rejected"


@dataclass(frozen=True, slots=True)
class ApplicationSubmission:
    """What a candidate sends with an application."""

    cover_letter: str
    resume_url: str | None = None


@dataclass(frozen=True, slots=True)
class Application:
    """A candidate's application for one job."""

    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class JobSummary:
    """The job of an application, as shown to the candidate."""

    title: str
    company_name: str
    status: JobStatus


@dataclass(frozen=True, slots=True)
class CandidateApplication:
    """An application in the candidate's own list."""

    application: Application
    job: JobSummary


@dataclass(frozen=True, slots=True)
class Applicant:
    """An application in the employer's list of a job's applicants."""

    application: Application
    candidate_email: str


class CandidateRoleRequiredError(PermissionDeniedError):
    default_message = "Only candidate accounts can apply for jobs and track applications."


class EmployerRoleRequiredError(PermissionDeniedError):
    default_message = "Only employer accounts can review applications."


class NotJobOwnerError(PermissionDeniedError):
    default_message = "You can only review applications for your own job postings."


class ApplicationNotFoundError(NotFoundError):
    default_message = "The application was not found."


class JobClosedError(ConflictError):
    default_message = "This job is closed and no longer accepts applications."


class DuplicateApplicationError(ConflictError):
    default_message = "You have already applied for this job."
