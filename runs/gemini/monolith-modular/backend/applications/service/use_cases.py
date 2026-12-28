"""Use cases, business rules, and ownership enforcement for the `applications` module.

Cross-module data (job status/ownership/titles and candidate emails) is obtained
exclusively through the public interfaces `jobs.public` and `identity.public`.
"""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from applications.data import repository
from applications.data.models import Application
from applications.data.repository import DuplicateApplicationError
from applications.service.types import (
    ApplicationRecord,
    ApplicationStatus,
    CandidateApplicationItem,
    CandidateApplicationPage,
    EmployerApplicationItem,
    EmployerApplicationPage,
)
from identity.public import UserRole, get_users_by_ids
from jobs.public import JobStatus, get_job_summaries_by_ids, get_job_summary
from shared.errors import ConflictError, ForbiddenError, NotFoundError
from shared.security import AuthenticatedPrincipal


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _to_application_record(application: Application) -> ApplicationRecord:
    return ApplicationRecord(
        id=application.id,
        job_id=application.job_id,
        candidate_id=application.candidate_id,
        cover_letter=application.cover_letter,
        resume_url=application.resume_url,
        status=ApplicationStatus(application.status),
        created_at=_ensure_utc(application.created_at),
        updated_at=_ensure_utc(application.updated_at),
    )


def _require_candidate(principal: AuthenticatedPrincipal) -> None:
    if principal.role != UserRole.CANDIDATE:
        raise ForbiddenError("Only candidates can perform this action.")


def _require_employer(principal: AuthenticatedPrincipal) -> None:
    if principal.role != UserRole.EMPLOYER:
        raise ForbiddenError("Only employers can perform this action.")


def submit_application(
    db: Session,
    *,
    principal: AuthenticatedPrincipal,
    job_id: int,
    cover_letter: str,
    resume_url: str | None,
) -> ApplicationRecord:
    """Submit a candidate application to a published job with duplicate prevention."""
    _require_candidate(principal)

    job = get_job_summary(db, job_id)
    if job is None:
        raise NotFoundError("Job posting not found.")

    if job.status != JobStatus.PUBLISHED:
        raise ConflictError("Applications cannot be submitted to a closed job.")

    existing = repository.get_by_job_and_candidate(
        db,
        job_id=job_id,
        candidate_id=principal.user_id,
    )
    if existing is not None:
        raise ConflictError("You have already submitted an application for this job.")

    try:
        created = repository.create_application(
            db,
            job_id=job_id,
            candidate_id=principal.user_id,
            cover_letter=cover_letter.strip(),
            resume_url=resume_url,
            status=ApplicationStatus.SUBMITTED.value,
        )
    except DuplicateApplicationError as exc:
        raise ConflictError("You have already submitted an application for this job.") from exc

    return _to_application_record(created)


def list_my_applications(
    db: Session,
    *,
    principal: AuthenticatedPrincipal,
    page: int = 1,
    page_size: int = 10,
) -> CandidateApplicationPage:
    """List applications submitted by the authenticated candidate, including job titles."""
    _require_candidate(principal)

    rows, total = repository.list_candidate_applications(
        db,
        candidate_id=principal.user_id,
        page=page,
        page_size=page_size,
    )
    job_summaries = get_job_summaries_by_ids(db, [row.job_id for row in rows])

    items = [
        CandidateApplicationItem(
            application=_to_application_record(row),
            job_title=job_summaries[row.job_id].title if row.job_id in job_summaries else "",
        )
        for row in rows
    ]
    return CandidateApplicationPage(
        items=items,
        page=page,
        page_size=page_size,
        total=total,
    )


def list_applicants_for_job(
    db: Session,
    *,
    principal: AuthenticatedPrincipal,
    job_id: int,
    page: int = 1,
    page_size: int = 10,
) -> EmployerApplicationPage:
    """List applicants for an employer-owned job (published or closed), with candidate emails."""
    _require_employer(principal)

    job = get_job_summary(db, job_id)
    if job is None:
        raise NotFoundError("Job posting not found.")

    if job.employer_id != principal.user_id:
        raise ForbiddenError("You can only view applicants for your own job postings.")

    rows, total = repository.list_job_applications(
        db,
        job_id=job_id,
        page=page,
        page_size=page_size,
    )
    user_summaries = get_users_by_ids(db, [row.candidate_id for row in rows])

    items = [
        EmployerApplicationItem(
            application=_to_application_record(row),
            candidate_email=(
                user_summaries[row.candidate_id].email
                if row.candidate_id in user_summaries
                else ""
            ),
        )
        for row in rows
    ]
    return EmployerApplicationPage(
        items=items,
        page=page,
        page_size=page_size,
        total=total,
    )


def update_application_status(
    db: Session,
    *,
    principal: AuthenticatedPrincipal,
    application_id: int,
    status: ApplicationStatus,
) -> ApplicationRecord:
    """Update the review status of an application belonging to an employer-owned job."""
    _require_employer(principal)

    application = repository.get_application_by_id(db, application_id)
    if application is None:
        raise NotFoundError("Application not found.")

    job = get_job_summary(db, application.job_id)
    if job is None:
        raise NotFoundError("Job posting not found.")

    if job.employer_id != principal.user_id:
        raise ForbiddenError("Only the employer owning this job can update its applications.")

    updated = repository.update_application_status(db, application, status=status.value)
    return _to_application_record(updated)
