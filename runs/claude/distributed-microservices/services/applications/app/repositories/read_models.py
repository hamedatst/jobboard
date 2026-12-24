"""Data access for the job and user read models."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import JobSnapshot, UserSnapshot
from app.domain import JobSnapshotData, UserSnapshotData


class JobSnapshotRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_for_update(self, job_id: int) -> JobSnapshot | None:
        return await self._session.get(JobSnapshot, job_id, with_for_update=True)

    async def get(self, job_id: int, *, for_share: bool = False) -> JobSnapshot | None:
        """Load a job snapshot; ``for_share`` blocks concurrent snapshot updates until the
        transaction ends (``SELECT ... FOR SHARE``)."""
        statement = select(JobSnapshot).where(JobSnapshot.job_id == job_id)
        if for_share:
            statement = statement.with_for_update(read=True)
        return (await self._session.scalars(statement)).one_or_none()

    def add(self, data: JobSnapshotData) -> JobSnapshot:
        snapshot = JobSnapshot(job_id=data.job_id)
        self.apply(snapshot, data)
        self._session.add(snapshot)
        return snapshot

    @staticmethod
    def apply(snapshot: JobSnapshot, data: JobSnapshotData) -> None:
        snapshot.employer_id = data.employer_id
        snapshot.title = data.title
        snapshot.company_name = data.company_name
        snapshot.status = data.status.value
        snapshot.version = data.version
        snapshot.source_updated_at = data.source_updated_at


class UserSnapshotRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, user_id: int) -> UserSnapshot | None:
        return await self._session.get(UserSnapshot, user_id)

    def add(self, data: UserSnapshotData) -> UserSnapshot:
        snapshot = UserSnapshot(user_id=data.user_id, email=data.email, role=data.role.value)
        self._session.add(snapshot)
        return snapshot
