from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import OutboxEvent, User
from app.domain import Role
from app.repositories.users import UserRepository
from app.security.tokens import AccessTokenIssuer
from app.services.accounts import AccountService, EmailAlreadyRegisteredError
from tests.conftest import SIGNING_KEY, fast_password_hasher

ISSUER = AccessTokenIssuer(
    SIGNING_KEY, issuer="jobboard-identity", audience="jobboard-api", ttl=timedelta(minutes=5)
)


def accounts(session: AsyncSession) -> AccountService:
    return AccountService(session, fast_password_hasher(), ISSUER, producer="identity")


async def test_concurrent_duplicate_registration_is_reported_as_conflict(
    session_factory: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    async with session_factory() as session:
        await accounts(session).register(
            email="ada@example.com", password="password-1", role=Role.CANDIDATE
        )

    # Simulate a concurrent request that passed the duplicate check before the first commit:
    # the unique lower(email) index must still reject the second account.
    async def not_found(self: UserRepository, email: str) -> None:
        return None

    monkeypatch.setattr(UserRepository, "find_by_email", not_found)
    async with session_factory() as session:
        with pytest.raises(EmailAlreadyRegisteredError):
            await accounts(session).register(
                email="ADA@example.com", password="password-2", role=Role.EMPLOYER
            )

    async with session_factory() as session:
        assert len((await session.scalars(select(User))).all()) == 1
        assert len((await session.scalars(select(OutboxEvent))).all()) == 1
