from datetime import UTC, datetime

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Application, JobSnapshot


def published_job(job_id: int = 1) -> JobSnapshot:
    return JobSnapshot(
        job_id=job_id,
        employer_id=10,
        title="Data Analyst",
        company_name="Acme",
        status="Published",
        version=1,
        source_updated_at=datetime.now(UTC),
    )


async def test_application_defaults_to_submitted(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        session.add(published_job())
        application = Application(job_id=1, candidate_id=20, cover_letter="I would love to join.")
        session.add(application)
        await session.commit()
        await session.refresh(application)

    assert application.status == "Submitted"
    assert application.resume_url is None


async def test_candidate_cannot_apply_twice_to_the_same_job(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        session.add(published_job())
        session.add(Application(job_id=1, candidate_id=20, cover_letter="First application."))
        await session.commit()

        session.add(Application(job_id=1, candidate_id=20, cover_letter="Second application."))
        with pytest.raises(IntegrityError):
            await session.commit()
