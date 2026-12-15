"""Request and response schemas for job applications and review."""

from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, field_validator

from app.api.schemas.job import JobStatusLiteral

ApplicationStatusLiteral = Literal["Submitted", "Reviewed", "Rejected"]


def _validate_cover_letter(value: str) -> str:
    trimmed = value.strip()
    if len(trimmed) < 20:
        raise ValueError("Cover letter must contain at least 20 characters.")
    if len(trimmed) > 1000:
        raise ValueError("Cover letter must contain at most 1000 characters.")
    return trimmed


def _validate_resume_url(value: str | None) -> str | None:
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed or len(trimmed) > 2048 or any(ch.isspace() for ch in trimmed):
        raise ValueError("Resume URL must be a valid absolute HTTP or HTTPS URL.")

    parsed = urlsplit(trimmed)
    hostname = parsed.hostname
    if (
        parsed.scheme.lower() not in {"http", "https"}
        or not parsed.netloc
        or not hostname
        or hostname.startswith(".")
        or hostname.endswith(".")
        or ".." in hostname
        or ("." not in hostname and hostname != "localhost")
    ):
        raise ValueError("Resume URL must be a valid absolute HTTP or HTTPS URL.")

    return trimmed


class ApplicationCreateRequest(BaseModel):
    """Payload accepted by POST /api/jobs/{id}/applications."""

    cover_letter: str
    resume_url: str | None = None

    @field_validator("cover_letter")
    @classmethod
    def validate_cover_letter(cls, value: str) -> str:
        return _validate_cover_letter(value)

    @field_validator("resume_url")
    @classmethod
    def validate_resume_url(cls, value: str | None) -> str | None:
        return _validate_resume_url(value)


class ApplicationStatusUpdateRequest(BaseModel):
    """Payload accepted by PATCH /api/applications/{id}/status."""

    status: ApplicationStatusLiteral


class ApplicationResponse(BaseModel):
    """Base application representation returned on submission and status updates."""

    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatusLiteral
    created_at: datetime
    updated_at: datetime


class CandidateApplicationResponse(ApplicationResponse):
    """Candidate listing representation including job title and job metadata."""

    job_title: str
    company_name: str
    job_status: JobStatusLiteral


class EmployerApplicantResponse(ApplicationResponse):
    """Employer listing representation including applicant email."""

    candidate_email: str


class CandidateApplicationListResponse(BaseModel):
    """Paginated response for GET /api/me/applications."""

    items: list[CandidateApplicationResponse]
    page: int
    page_size: int
    total: int


class EmployerApplicantListResponse(BaseModel):
    """Paginated response for GET /api/jobs/{id}/applications."""

    items: list[EmployerApplicantResponse]
    page: int
    page_size: int
    total: int
