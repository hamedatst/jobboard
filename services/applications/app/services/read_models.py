"""Use cases that keep the local read models in sync with other services' events."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain import JobSnapshotData, UserSnapshotData
from app.repositories.read_models import JobSnapshotRepository, UserSnapshotRepository


class ReadModelService:
    def __init__(self, session: AsyncSession) -> None:
        self._jobs = JobSnapshotRepository(session)
        self._users = UserSnapshotRepository(session)

    async def apply_job_change(self, data: JobSnapshotData) -> bool:
        """Insert or update a job snapshot; ignore versions that are not newer.

        Returns ``True`` when the snapshot changed. The version check makes the projection
        correct even when events are re-delivered or processed out of order.
        """
        current = await self._jobs.get_for_update(data.job_id)
        if current is None:
            self._jobs.add(data)
            return True
        if data.version <= current.version:
            return False
        self._jobs.apply(current, data)
        return True

    async def record_user(self, data: UserSnapshotData) -> bool:
        """Store a newly registered user; accounts are immutable, so repeats are no-ops."""
        if await self._users.get(data.user_id) is not None:
            return False
        self._users.add(data)
        return True
