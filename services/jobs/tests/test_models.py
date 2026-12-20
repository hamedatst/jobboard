from typing import Any

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Job


def job_fields(**overrides: Any) -> dict[str, Any]:
    fields: dict[str, Any] = {
        "employer_id": 7,
        "title": "Backend Engineer",
        "company_name": "Acme",
        "description": "Build and operate the services behind our recruitment product.",
        "location": "Venice",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
    }
    return fields | overrides


async def test_new_jobs_are_published_by_default_with_version_one(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        job = Job(**job_fields())
        session.add(job)
        await session.commit()
        await session.refresh(job)

    assert job.status == "Published"
    assert job.version == 1
    assert job.created_at is not None


@pytest.mark.parametrize(
    "overrides",
    [{"status": "Draft"}, {"work_mode": "Office"}, {"employment_type": "Contract"}],
)
async def test_enumerated_columns_reject_unknown_values(
    session_factory: async_sessionmaker[AsyncSession], overrides: dict[str, Any]
) -> None:
    async with session_factory() as session:
        session.add(Job(**job_fields(**overrides)))
        with pytest.raises(IntegrityError):
            await session.commit()
