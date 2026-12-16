from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import Application, JobProjection


class DuplicateApplicationRepositoryError(Exception):
    """Raised when inserting an application violates unique (job_id, candidate_id)."""


@dataclass(frozen=True)
class ApplicationRecord:
    application: Application
    job_title: str
    company_name: str
    job_status: str


class ApplicationRepository:
    """Data-access layer for Applications and local JobProjection read models."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def get_job_projection(self, job_id: UUID) -> JobProjection | None:
        with self._session_factory() as session:
            return session.get(JobProjection, job_id)

    def get_by_id(self, application_id: UUID) -> ApplicationRecord | None:
        with self._session_factory() as session:
            statement = (
                select(Application, JobProjection)
                .outerjoin(JobProjection, Application.job_id == JobProjection.job_id)
                .where(Application.id == application_id)
            )
            row = session.execute(statement).first()
            if row is None:
                return None
            application, projection = row
            return ApplicationRecord(
                application=application,
                job_title=projection.title if projection is not None else "",
                company_name=projection.company_name if projection is not None else "",
                job_status=projection.status if projection is not None else "Closed",
            )

    def exists_for_job_and_candidate(self, *, job_id: UUID, candidate_id: UUID) -> bool:
        with self._session_factory() as session:
            statement = select(Application.id).where(
                Application.job_id == job_id,
                Application.candidate_id == candidate_id,
            )
            return session.scalar(statement) is not None

    def create(
        self,
        *,
        job_id: UUID,
        candidate_id: UUID,
        candidate_email: str,
        cover_letter: str,
        resume_url: str | None,
    ) -> Application:
        now = datetime.now(UTC)
        with self._session_factory() as session:
            application = Application(
                job_id=job_id,
                candidate_id=candidate_id,
                candidate_email=candidate_email,
                cover_letter=cover_letter,
                resume_url=resume_url,
                status="Submitted",
                created_at=now,
                updated_at=now,
            )
            session.add(application)
            try:
                session.commit()
            except IntegrityError as exc:
                session.rollback()
                raise DuplicateApplicationRepositoryError(
                    "Duplicate application for job and candidate"
                ) from exc
            session.refresh(application)
            return application

    def list_by_candidate(
        self,
        *,
        candidate_id: UUID,
        page: int = 1,
        page_size: int = 10,
    ) -> tuple[list[ApplicationRecord], int]:
        condition = Application.candidate_id == candidate_id
        with self._session_factory() as session:
            total = int(
                session.scalar(select(func.count()).select_from(Application).where(condition)) or 0
            )
            statement = (
                select(Application, JobProjection)
                .outerjoin(JobProjection, Application.job_id == JobProjection.job_id)
                .where(condition)
                .order_by(Application.created_at.desc(), Application.id.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
            rows = session.execute(statement).all()
            items = [
                ApplicationRecord(
                    application=app,
                    job_title=proj.title if proj is not None else "",
                    company_name=proj.company_name if proj is not None else "",
                    job_status=proj.status if proj is not None else "Closed",
                )
                for app, proj in rows
            ]
            return items, total

    def list_by_job(
        self,
        *,
        job_id: UUID,
        page: int = 1,
        page_size: int = 10,
    ) -> tuple[list[ApplicationRecord], int]:
        condition = Application.job_id == job_id
        with self._session_factory() as session:
            total = int(
                session.scalar(select(func.count()).select_from(Application).where(condition)) or 0
            )
            statement = (
                select(Application, JobProjection)
                .outerjoin(JobProjection, Application.job_id == JobProjection.job_id)
                .where(condition)
                .order_by(Application.created_at.desc(), Application.id.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
            rows = session.execute(statement).all()
            items = [
                ApplicationRecord(
                    application=app,
                    job_title=proj.title if proj is not None else "",
                    company_name=proj.company_name if proj is not None else "",
                    job_status=proj.status if proj is not None else "Closed",
                )
                for app, proj in rows
            ]
            return items, total

    def update_status(self, *, application_id: UUID, new_status: str) -> ApplicationRecord | None:
        now = datetime.now(UTC)
        with self._session_factory() as session:
            application = session.get(Application, application_id)
            if application is None:
                return None
            application.status = new_status
            application.updated_at = now
            session.commit()
            session.refresh(application)
            projection = session.get(JobProjection, application.job_id)
            return ApplicationRecord(
                application=application,
                job_title=projection.title if projection is not None else "",
                company_name=projection.company_name if projection is not None else "",
                job_status=projection.status if projection is not None else "Closed",
            )
