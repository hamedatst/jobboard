"""Pydantic request and response schemas for application endpoints."""

from typing import Annotated, Any
from urllib.parse import urlsplit

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator

from app.api.schemas.common import UtcDateTime
from app.db.models import ApplicationStatus, JobStatus


def _strip_string(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip()
    return value


CoverLetterStr = Annotated[
    str,
    BeforeValidator(_strip_string),
    Field(min_length=20, max_length=1000),
]


class ApplicationCreateRequest(BaseModel):
    """Payload accepted by POST /api/jobs/{id}/applications."""

    cover_letter: CoverLetterStr
    resume_url: str | None = None

    @field_validator("resume_url")
    @classmethod
    def validate_resume_url(cls, value: str | None) -> str | None:
        """Ensure optional resume_url is a valid absolute HTTP or HTTPS URL when supplied."""
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Resume URL must be a valid HTTP or HTTPS URL, or omitted/null.")
        if len(stripped) > 2048 or any(ch.isspace() for ch in stripped):
            raise ValueError("Resume URL must be a valid HTTP or HTTPS URL without spaces.")
        parsed = urlsplit(stripped)
        if (
            parsed.scheme.lower() not in {"http", "https"}
            or not parsed.netloc
            or not parsed.hostname
        ):
            raise ValueError("Resume URL must be an absolute HTTP or HTTPS URL.")
        return stripped


class ApplicationStatusUpdateRequest(BaseModel):
    """Payload accepted by PATCH /api/applications/{id}/status."""

    status: ApplicationStatus


class ApplicationResponse(BaseModel):
    """Core application representation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: UtcDateTime
    updated_at: UtcDateTime


class CandidateApplicationItem(ApplicationResponse):
    """Application representation for candidate tracking views."""

    job_title: str
    company_name: str
    job_status: JobStatus


class CandidateApplicationListResponse(BaseModel):
    """Paginated candidate application listing payload."""

    items: list[CandidateApplicationItem]
    page: int
    page_size: int
    total: int


class EmployerApplicationItem(ApplicationResponse):
    """Application representation for employer applicant review views."""

    candidate_email: str


class EmployerApplicationListResponse(BaseModel):
    """Paginated employer applicant listing payload."""

    items: list[EmployerApplicationItem]
    page: int
    page_size: int
    total: int
