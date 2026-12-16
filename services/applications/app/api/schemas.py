from datetime import UTC, datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from app.repositories.application_repository import ApplicationRecord

ApplicationStatus = Literal["Submitted", "Reviewed", "Rejected"]

CoverLetterStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=20, max_length=1000)
]


def _validate_resume_url(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped:
        raise ValueError("Resume URL must be a valid absolute HTTP or HTTPS URL.")
    if len(stripped) > 2048:
        raise ValueError("Resume URL must be at most 2048 characters.")
    if any(char.isspace() for char in stripped):
        raise ValueError("Resume URL must not contain whitespace.")
    parsed = urlsplit(stripped)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError("Resume URL must be a valid absolute HTTP or HTTPS URL.")
    return stripped


OptionalResumeUrl = Annotated[str | None, AfterValidator(_validate_resume_url)]


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class ApplicationCreateRequest(BaseModel):
    cover_letter: CoverLetterStr
    resume_url: OptionalResumeUrl = None


class ApplicationStatusUpdateRequest(BaseModel):
    status: ApplicationStatus


class ApplicationResponse(BaseModel):
    id: str
    job_id: str
    candidate_id: str
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime
    job_title: str
    company_name: str
    job_status: str

    @classmethod
    def from_record(cls, record: ApplicationRecord) -> "ApplicationResponse":
        app = record.application
        return cls(
            id=str(app.id),
            job_id=str(app.job_id),
            candidate_id=str(app.candidate_id),
            cover_letter=app.cover_letter,
            resume_url=app.resume_url,
            status=app.status,  # type: ignore[arg-type]
            created_at=_ensure_utc(app.created_at),
            updated_at=_ensure_utc(app.updated_at),
            job_title=record.job_title,
            company_name=record.company_name,
            job_status=record.job_status,
        )


class EmployerApplicationResponse(ApplicationResponse):
    candidate_email: str

    @classmethod
    def from_record(cls, record: ApplicationRecord) -> "EmployerApplicationResponse":
        app = record.application
        return cls(
            id=str(app.id),
            job_id=str(app.job_id),
            candidate_id=str(app.candidate_id),
            candidate_email=app.candidate_email,
            cover_letter=app.cover_letter,
            resume_url=app.resume_url,
            status=app.status,  # type: ignore[arg-type]
            created_at=_ensure_utc(app.created_at),
            updated_at=_ensure_utc(app.updated_at),
            job_title=record.job_title,
            company_name=record.company_name,
            job_status=record.job_status,
        )


class CandidateApplicationListResponse(BaseModel):
    items: list[ApplicationResponse]
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total: int = Field(..., ge=0)


class EmployerApplicationListResponse(BaseModel):
    items: list[EmployerApplicationResponse]
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total: int = Field(..., ge=0)
