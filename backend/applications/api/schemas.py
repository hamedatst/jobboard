"""HTTP request and response schemas for the `applications` module."""

from datetime import datetime
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import BaseModel, BeforeValidator, Field

from applications.service.types import (
    ApplicationRecord,
    ApplicationStatus,
    CandidateApplicationItem,
    EmployerApplicationItem,
)

MAX_RESUME_URL_LENGTH = 2048


def _strip_string(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


def _validate_resume_url(value: object) -> str | None:
    """Validate optional absolute HTTP/HTTPS résumé URL (None permitted)."""
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("Résumé URL must be a valid HTTP or HTTPS URL.")

    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Résumé URL must be a valid absolute HTTP or HTTPS URL.")
    if len(cleaned) > MAX_RESUME_URL_LENGTH:
        raise ValueError(f"Résumé URL must be at most {MAX_RESUME_URL_LENGTH} characters.")
    if any(ch.isspace() for ch in cleaned):
        raise ValueError("Résumé URL must not contain whitespace.")

    parsed = urlsplit(cleaned)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Résumé URL must be a valid absolute HTTP or HTTPS URL.")

    return cleaned


TrimmedStr = Annotated[str, BeforeValidator(_strip_string)]
OptionalHttpUrl = Annotated[str | None, BeforeValidator(_validate_resume_url)]


class ApplicationCreateRequest(BaseModel):
    """Payload accepted by POST /api/jobs/{id}/applications."""

    cover_letter: TrimmedStr = Field(min_length=20, max_length=1000)
    resume_url: OptionalHttpUrl = None


class ApplicationStatusUpdateRequest(BaseModel):
    """Payload accepted by PATCH /api/applications/{id}/status."""

    status: ApplicationStatus


class ApplicationResponse(BaseModel):
    """Core application resource returned on submission and status updates."""

    id: int
    job_id: int
    candidate_id: int
    cover_letter: str
    resume_url: str | None
    status: ApplicationStatus
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_record(cls, record: ApplicationRecord) -> "ApplicationResponse":
        return cls(
            id=record.id,
            job_id=record.job_id,
            candidate_id=record.candidate_id,
            cover_letter=record.cover_letter,
            resume_url=record.resume_url,
            status=record.status,
            created_at=record.created_at,
            updated_at=record.updated_at,
        )


class CandidateApplicationResponse(ApplicationResponse):
    """Candidate-facing application listing item including `job_title`."""

    job_title: str

    @classmethod
    def from_item(cls, item: CandidateApplicationItem) -> "CandidateApplicationResponse":
        rec = item.application
        return cls(
            id=rec.id,
            job_id=rec.job_id,
            candidate_id=rec.candidate_id,
            cover_letter=rec.cover_letter,
            resume_url=rec.resume_url,
            status=rec.status,
            created_at=rec.created_at,
            updated_at=rec.updated_at,
            job_title=item.job_title,
        )


class EmployerApplicationResponse(ApplicationResponse):
    """Employer-facing applicant listing item including `candidate_email`."""

    candidate_email: str

    @classmethod
    def from_item(cls, item: EmployerApplicationItem) -> "EmployerApplicationResponse":
        rec = item.application
        return cls(
            id=rec.id,
            job_id=rec.job_id,
            candidate_id=rec.candidate_id,
            cover_letter=rec.cover_letter,
            resume_url=rec.resume_url,
            status=rec.status,
            created_at=rec.created_at,
            updated_at=rec.updated_at,
            candidate_email=item.candidate_email,
        )
