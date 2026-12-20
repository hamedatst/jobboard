import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import User


async def test_email_uniqueness_is_case_insensitive(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        session.add(User(email="Ada@Example.com", password_hash="hash", role="Candidate"))
        await session.commit()

        session.add(User(email="ada@example.com", password_hash="hash", role="Employer"))
        with pytest.raises(IntegrityError):
            await session.commit()


async def test_role_is_restricted_to_candidate_or_employer(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        session.add(User(email="admin@example.com", password_hash="hash", role="Admin"))
        with pytest.raises(IntegrityError):
            await session.commit()
