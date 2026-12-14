"""Data access repository for Application entities."""

from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import Application, ApplicationStatus, Job, User, utc_now
from app.services.exceptions import DuplicateApplicationError


@dataclass(frozen=True, slots=True)
class CandidateApplicationRecord:
    """Application joined with parent job metadata for candidate views."""

    application: Application
    job_title: str
    company_name: str
    job_status: str


@dataclass(frozen=True, slots=True)
class EmployerApplicationRecord:
    """Application joined with candidate email for employer review views."""

    application: Application
    candidate_email: str


class ApplicationRepository:
    """Encapsulates persistence and query operations for job applications."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, application_id: int) -> Application | None:
        """Retrieve an application by primary key."""
        statement = select(Application).where(Application.id == application_id)
        return self._session.scalar(statement)

    def get_by_job_and_candidate(self, job_id: int, candidate_id: int) -> Application | None:
        """Retrieve an existing application for a specific (job_id, candidate_id) pair."""
        statement = select(Application).where(
            Application.job_id == job_id,
            Application.candidate_id == candidate_id,
        )
        return self._session.scalar(statement)

    def create_application(
        self,
        *,
        job_id: int,
        candidate_id: int,
        cover_letter: str,
        resume_url: str | None,
    ) -> Application:
        """Persist a new job application and enforce unique (job_id, candidate_id)."""
        now = utc_now()
        application = Application(
            job_id=job_id,
            candidate_id=candidate_id,
            cover_letter=cover_letter,
            resume_url=resume_url,
            status=ApplicationStatus.SUBMITTED.value,
            created_at=now,
            updated_at=now,
        )
        self._session.add(application)
        try:
            self._session.commit()
        except IntegrityError as exc:
            self._session.rollback()
            raise DuplicateApplicationError(
                "You have already applied for this job posting."
            ) from exc
        self._session.refresh(application)
        return application

    def list_by_candidate(
        self,
        *,
        candidate_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[CandidateApplicationRecord], int]:
        """Return paginated applications submitted by the candidate, newest first."""
        count_stmt = (
            select(func.count())
            .select_from(Application)
            .where(Application.candidate_id == candidate_id)
        )
        total = int(self._session.scalar(count_stmt) or 0)

        items_stmt = (
            select(Application, Job.title, Job.company_name, Job.status)
            .join(Job, Application.job_id == Job.id)
            .where(Application.candidate_id == candidate_id)
            .order_by(Application.created_at.desc(), Application.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        rows = self._session.execute(items_stmt).all()
        records = [
            CandidateApplicationRecord(
                application=row[0],
                job_title=str(row[1]),
                company_name=str(row[2]),
                job_status=str(row[3]),
            )
            for row in rows
        ]
        return records, total

    def list_by_job(
        self,
        *,
        job_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[EmployerApplicationRecord], int]:
        """Return paginated applications for a specific job, newest first."""
        count_stmt = (
            select(func.count())
            .select_from(Application)
            .where(Application.job_id == job_id)
        )
        total = int(self._session.scalar(count_stmt) or 0)

        items_stmt = (
            select(Application, User.email)
            .join(User, Application.candidate_id == User.id)
            .where(Application.job_id == job_id)
            .order_by(Application.created_at.desc(), Application.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        rows = self._session.execute(items_stmt).all()
        records = [
            EmployerApplicationRecord(
                application=row[0],
                candidate_email=str(row[1]),
            )
            for row in rows
        ]
        return records, total

    def update_status(
        self,
        application: Application,
        status: ApplicationStatus,
    ) -> Application:
        """Update the review status of an application and persist updated_at."""
        application.status = status.value
        application.updated_at = utc_now()
        self._session.add(application)
        self._session.commit()
        self._session.refresh(application)
        return application
