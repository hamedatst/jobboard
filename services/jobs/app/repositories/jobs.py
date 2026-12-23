"""Data access for job postings."""

from collections.abc import Sequence

from sqlalchemy import ColumnElement, Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Job
from app.domain import JobFilters, JobStatus, Page, PageRequest


class JobRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, job_id: int, *, for_update: bool = False) -> Job | None:
        """Load a job; ``for_update`` locks its row until the transaction ends."""
        statement = select(Job).where(Job.id == job_id)
        if for_update:
            statement = statement.with_for_update()
        return (await self._session.scalars(statement)).one_or_none()

    async def add(self, job: Job) -> Job:
        self._session.add(job)
        await self._session.flush()  # assigns the id
        return job

    async def search_published(self, filters: JobFilters, page: PageRequest) -> Page[Job]:
        """Published jobs matching every supplied filter (text matching is case-insensitive)."""
        conditions: list[ColumnElement[bool]] = [Job.status == JobStatus.PUBLISHED.value]
        if filters.query:
            conditions.append(
                or_(
                    Job.title.icontains(filters.query, autoescape=True),
                    Job.company_name.icontains(filters.query, autoescape=True),
                )
            )
        if filters.location:
            conditions.append(Job.location.icontains(filters.location, autoescape=True))
        if filters.work_mode:
            conditions.append(Job.work_mode == filters.work_mode.value)
        if filters.employment_type:
            conditions.append(Job.employment_type == filters.employment_type.value)
        return await self._page(conditions, page)

    async def list_by_employer(self, employer_id: int, page: PageRequest) -> Page[Job]:
        """All jobs of one employer, published and closed."""
        return await self._page([Job.employer_id == employer_id], page)

    async def _page(
        self, conditions: Sequence[ColumnElement[bool]], page: PageRequest
    ) -> Page[Job]:
        total = await self._session.scalar(select(func.count()).select_from(Job).where(*conditions))
        items = await self._session.scalars(
            self._newest_first(select(Job).where(*conditions))
            .limit(page.page_size)
            .offset(page.offset)
        )
        return Page(items=items.all(), page=page.page, page_size=page.page_size, total=total or 0)

    @staticmethod
    def _newest_first(statement: Select[Job]) -> Select[Job]:
        # The id tie-breaker gives a total order, so pages never overlap or skip jobs.
        return statement.order_by(Job.created_at.desc(), Job.id.desc())
