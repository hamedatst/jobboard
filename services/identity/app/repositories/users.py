"""Data access for user accounts."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User
from app.domain import Role


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, user_id: int) -> User | None:
        return await self._session.get(User, user_id)

    async def find_by_email(self, email: str) -> User | None:
        """Case-insensitive lookup (matches the unique ``lower(email)`` index)."""
        statement = select(User).where(func.lower(User.email) == email.lower())
        return (await self._session.scalars(statement)).one_or_none()

    async def add(self, *, email: str, password_hash: str, role: Role) -> User:
        user = User(email=email, password_hash=password_hash, role=role.value)
        self._session.add(user)
        await self._session.flush()  # assigns the id
        return user
