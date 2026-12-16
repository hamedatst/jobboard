from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import User


class DuplicateEmailRepositoryError(Exception):
    """Raised when inserting a user violates case-insensitive email uniqueness."""


class UserRepository:
    """Data-access layer for User records owned by the Identity service."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def get_by_email(self, email: str) -> User | None:
        normalized = email.strip().lower()
        with self._session_factory() as session:
            statement = select(User).where(func.lower(User.email) == normalized)
            return session.scalar(statement)

    def get_by_id(self, user_id: UUID) -> User | None:
        with self._session_factory() as session:
            return session.get(User, user_id)

    def create(self, *, email: str, password_hash: str, role: str) -> User:
        normalized_email = email.strip().lower()
        with self._session_factory() as session:
            user = User(
                email=normalized_email,
                password_hash=password_hash,
                role=role,
                created_at=datetime.now(UTC),
            )
            session.add(user)
            try:
                session.commit()
            except IntegrityError as exc:
                session.rollback()
                raise DuplicateEmailRepositoryError("Email already registered") from exc
            session.refresh(user)
            return user
