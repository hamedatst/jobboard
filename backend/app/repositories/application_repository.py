"""Data access for job applications."""

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import Application, Job, User
from app.domain.applications import ApplicationDraft, CandidateApplication, JobApplicant
from app.domain.enums import ApplicationStatus
from app.domain.errors import ApplicationAlreadyExistsError
from app.domain.pagination import Page, PageRequest

# One application per candidate and job (named by the metadata naming convention).
ONE_APPLICATION_PER_JOB_CONSTRAINT = "uq_applications_job_id_candidate_id"

# Newest first; the id breaks ties so pages never overlap or skip rows.
_NEWEST_FIRST = (Application.created_at.desc(), Application.id.desc())


def _violated_constraint(error: IntegrityError) -> str | None:
    diagnostics = getattr(error.orig, "diag", None)
    constraint_name = getattr(diagnostics, "constraint_name", None)
    return constraint_name if isinstance(constraint_name, str) else None


class ApplicationRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, *, job_id: int, candidate_id: int, draft: ApplicationDraft) -> Application:
        """Insert an application; the caller commits the transaction.

        The insert runs in a savepoint. If a concurrent request created the same application
        first, the unique constraint rejects it and only the savepoint is rolled back.
        """
        application = Application(
            job_id=job_id,
            candidate_id=candidate_id,
            cover_letter=draft.cover_letter,
            resume_url=draft.resume_url,
            status=ApplicationStatus.SUBMITTED,
        )
        try:
            with self._session.begin_nested():
                self._session.add(application)
        except IntegrityError as error:
            if _violated_constraint(error) == ONE_APPLICATION_PER_JOB_CONSTRAINT:
                raise ApplicationAlreadyExistsError from error
            raise
        self._session.refresh(application)
        return application

    def exists(self, *, job_id: int, candidate_id: int) -> bool:
        statement = select(Application.id).where(
            Application.job_id == job_id, Application.candidate_id == candidate_id
        )
        return self._session.scalar(statement) is not None

    def get_by_id(self, application_id: int) -> Application | None:
        return self._session.get(Application, application_id)

    def save(self, application: Application) -> Application:
        """Write pending changes and reload database-generated values (``updated_at``)."""
        self._session.flush()
        self._session.refresh(application)
        return application

    def list_for_candidate(
        self, candidate_id: int, request: PageRequest
    ) -> Page[CandidateApplication]:
        condition = Application.candidate_id == candidate_id
        statement = (
            select(Application, Job.title, Job.company_name, Job.status)
            .join(Job, Application.job_id == Job.id)
            .where(condition)
            .order_by(*_NEWEST_FIRST)
            .offset(request.offset)
            .limit(request.page_size)
        )
        items = [
            CandidateApplication(application, title, company_name, status)
            for application, title, company_name, status in self._session.execute(statement)
        ]
        return Page(items=items, total=self._count(condition), request=request)

    def list_for_job(self, job_id: int, request: PageRequest) -> Page[JobApplicant]:
        condition = Application.job_id == job_id
        statement = (
            select(Application, User.email)
            .join(User, Application.candidate_id == User.id)
            .where(condition)
            .order_by(*_NEWEST_FIRST)
            .offset(request.offset)
            .limit(request.page_size)
        )
        items = [
            JobApplicant(application, email)
            for application, email in self._session.execute(statement)
        ]
        return Page(items=items, total=self._count(condition), request=request)

    def _count(self, condition: ColumnElement[bool]) -> int:
        total = self._session.scalar(select(func.count()).select_from(Application).where(condition))
        return total or 0
