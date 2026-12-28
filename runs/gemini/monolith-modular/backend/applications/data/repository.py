"""Data-access repository for the `applications` module (owns `applications` table exclusively)."""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from applications.data.models import Application


class DuplicateApplicationError(Exception):
    """Raised when a candidate attempts to apply twice for the same job."""


def get_application_by_id(db: Session, application_id: int) -> Application | None:
    """Fetch a single application by primary key."""
    return db.get(Application, application_id)


def get_by_job_and_candidate(
    db: Session,
    *,
    job_id: int,
    candidate_id: int,
) -> Application | None:
    """Check whether a candidate has already submitted an application for a job."""
    stmt = select(Application).where(
        Application.job_id == job_id,
        Application.candidate_id == candidate_id,
    )
    return db.scalar(stmt)


def create_application(
    db: Session,
    *,
    job_id: int,
    candidate_id: int,
    cover_letter: str,
    resume_url: str | None,
    status: str,
) -> Application:
    """Persist a new job application, enforcing the unique `(job_id, candidate_id)` constraint."""
    now = datetime.now(UTC)
    application = Application(
        job_id=job_id,
        candidate_id=candidate_id,
        cover_letter=cover_letter,
        resume_url=resume_url,
        status=status,
        created_at=now,
        updated_at=now,
    )
    db.add(application)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateApplicationError("Candidate has already applied to this job.") from exc
    db.refresh(application)
    return application


def update_application_status(
    db: Session,
    application: Application,
    *,
    status: str,
) -> Application:
    """Persist an updated review status on an existing application."""
    application.status = status
    application.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(application)
    return application


def list_candidate_applications(
    db: Session,
    *,
    candidate_id: int,
    page: int,
    page_size: int,
) -> tuple[list[Application], int]:
    """List applications submitted by a specific candidate, newest first."""
    condition = Application.candidate_id == candidate_id

    count_stmt = select(func.count()).select_from(Application).where(condition)
    total = int(db.scalar(count_stmt) or 0)

    offset = (page - 1) * page_size
    items_stmt = (
        select(Application)
        .where(condition)
        .order_by(Application.created_at.desc(), Application.id.desc())
        .offset(offset)
        .limit(page_size)
    )
    items = list(db.scalars(items_stmt).all())
    return items, total


def list_job_applications(
    db: Session,
    *,
    job_id: int,
    page: int,
    page_size: int,
) -> tuple[list[Application], int]:
    """List applications submitted for a specific job, newest first."""
    condition = Application.job_id == job_id

    count_stmt = select(func.count()).select_from(Application).where(condition)
    total = int(db.scalar(count_stmt) or 0)

    offset = (page - 1) * page_size
    items_stmt = (
        select(Application)
        .where(condition)
        .order_by(Application.created_at.desc(), Application.id.desc())
        .offset(offset)
        .limit(page_size)
    )
    items = list(db.scalars(items_stmt).all())
    return items, total
