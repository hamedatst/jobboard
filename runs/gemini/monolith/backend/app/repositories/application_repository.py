"""Data access repository for Application entities."""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models.application import Application, ApplicationStatus
from app.db.models.job import Job
from app.db.models.user import User


class DuplicateApplicationIntegrityError(Exception):
    """Raised when the unique (job_id, candidate_id) DB constraint is violated."""


class ApplicationRepository:
    """Encapsulates PostgreSQL persistence and query operations for Application records."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, application_id: int) -> Application | None:
        """Return an application by primary key, or None if not found."""
        return self._session.get(Application, application_id)

    def get_by_id_with_job(self, application_id: int) -> tuple[Application, Job] | None:
        """Return an (Application, Job) pair by application ID, or None if not found."""
        stmt = (
            select(Application, Job)
            .join(Job, Application.job_id == Job.id)
            .where(Application.id == application_id)
        )
        row = self._session.execute(stmt).first()
        if row is None:
            return None
        return row[0], row[1]

    def get_by_job_and_candidate(self, *, job_id: int, candidate_id: int) -> Application | None:
        """Return an existing application for a (job_id, candidate_id) pair, if any."""
        stmt = select(Application).where(
            Application.job_id == job_id,
            Application.candidate_id == candidate_id,
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def create(
        self,
        *,
        job_id: int,
        candidate_id: int,
        cover_letter: str,
        resume_url: str | None,
    ) -> Application:
        """Persist a new Submitted application and return the refreshed ORM entity."""
        now = datetime.now(UTC)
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
            raise DuplicateApplicationIntegrityError("Duplicate application.") from exc
        self._session.refresh(application)
        return application

    def update_status(self, application: Application, *, status: str) -> Application:
        """Update an application's review status and persist the change."""
        application.status = status
        application.updated_at = datetime.now(UTC)
        self._session.add(application)
        self._session.commit()
        self._session.refresh(application)
        return application

    def list_by_candidate(
        self,
        *,
        candidate_id: int,
        page: int = 1,
        page_size: int = 10,
    ) -> tuple[list[tuple[Application, Job]], int]:
        """Return paginated (Application, Job) rows for a candidate, newest first."""
        count_stmt = (
            select(func.count())
            .select_from(Application)
            .where(Application.candidate_id == candidate_id)
        )
        total = int(self._session.execute(count_stmt).scalar_one())

        offset = (page - 1) * page_size
        items_stmt = (
            select(Application, Job)
            .join(Job, Application.job_id == Job.id)
            .where(Application.candidate_id == candidate_id)
            .order_by(Application.created_at.desc(), Application.id.desc())
            .offset(offset)
            .limit(page_size)
        )
        rows = [(row[0], row[1]) for row in self._session.execute(items_stmt).all()]
        return rows, total

    def list_by_job(
        self,
        *,
        job_id: int,
        page: int = 1,
        page_size: int = 10,
    ) -> tuple[list[tuple[Application, User]], int]:
        """Return paginated (Application, Candidate User) rows for a job, newest first."""
        count_stmt = (
            select(func.count())
            .select_from(Application)
            .where(Application.job_id == job_id)
        )
        total = int(self._session.execute(count_stmt).scalar_one())

        offset = (page - 1) * page_size
        items_stmt = (
            select(Application, User)
            .join(User, Application.candidate_id == User.id)
            .where(Application.job_id == job_id)
            .order_by(Application.created_at.desc(), Application.id.desc())
            .offset(offset)
            .limit(page_size)
        )
        rows = [(row[0], row[1]) for row in self._session.execute(items_stmt).all()]
        return rows, total
