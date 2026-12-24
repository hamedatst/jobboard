"""Data access for applications, joined with the job and user read models for listings."""

from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import ColumnElement, Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Application, JobSnapshot, UserSnapshot
from app.domain import Page, PageRequest


@dataclass(frozen=True)
class ApplicationWithJob:
    """A candidate's application with the details of its job (from the job read model)."""

    application: Application
    job: JobSnapshot


@dataclass(frozen=True)
class ApplicationWithCandidate:
    """An application with its candidate's email (``None`` until the account is replicated)."""

    application: Application
    candidate_email: str | None


class ApplicationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, application: Application) -> Application:
        self._session.add(application)
        await self._session.flush()  # assigns the id; the unique constraint is checked here
        return application

    async def get(self, application_id: int, *, for_update: bool = False) -> Application | None:
        """Load an application; ``for_update`` locks its row until the transaction ends."""
        statement = select(Application).where(Application.id == application_id)
        if for_update:
            statement = statement.with_for_update()
        return (await self._session.scalars(statement)).one_or_none()

    async def exists(self, job_id: int, candidate_id: int) -> bool:
        statement = select(Application.id).where(
            Application.job_id == job_id, Application.candidate_id == candidate_id
        )
        return (await self._session.scalar(statement)) is not None

    async def list_for_candidate(
        self, candidate_id: int, page: PageRequest, *, job_id: int | None = None
    ) -> Page[ApplicationWithJob]:
        """A candidate's applications (optionally for one job), newest first."""
        conditions = [Application.candidate_id == candidate_id]
        if job_id is not None:
            conditions.append(Application.job_id == job_id)
        statement = select(Application, JobSnapshot).join(
            JobSnapshot, JobSnapshot.job_id == Application.job_id
        )
        rows = (await self._session.execute(self._paged(statement, conditions, page))).all()
        return Page(
            items=[ApplicationWithJob(application, job) for application, job in rows],
            page=page.page,
            page_size=page.page_size,
            total=await self._count(conditions),
        )

    async def list_for_job(self, job_id: int, page: PageRequest) -> Page[ApplicationWithCandidate]:
        """The applications to one job with each candidate's email, newest first."""
        conditions = [Application.job_id == job_id]
        statement = select(Application, UserSnapshot.email).outerjoin(
            UserSnapshot, UserSnapshot.user_id == Application.candidate_id
        )
        rows = (await self._session.execute(self._paged(statement, conditions, page))).all()
        return Page(
            items=[ApplicationWithCandidate(application, email) for application, email in rows],
            page=page.page,
            page_size=page.page_size,
            total=await self._count(conditions),
        )

    async def _count(self, conditions: Sequence[ColumnElement[bool]]) -> int:
        statement = select(func.count()).select_from(Application).where(*conditions)
        return (await self._session.scalar(statement)) or 0

    @staticmethod
    def _paged[*RowT](
        statement: Select[*RowT], conditions: Sequence[ColumnElement[bool]], page: PageRequest
    ) -> Select[*RowT]:
        # The id tie-breaker gives a total order, so pages never overlap or skip applications.
        return (
            statement.where(*conditions)
            .order_by(Application.created_at.desc(), Application.id.desc())
            .limit(page.page_size)
            .offset(page.offset)
        )
