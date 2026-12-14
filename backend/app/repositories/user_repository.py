"""Data access repository for User entities."""

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models.user import User


class DuplicateEmailIntegrityError(Exception):
    """Raised when a database uniqueness constraint rejects a duplicate email."""


class UserRepository:
    """Encapsulates PostgreSQL persistence operations for User records."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: int) -> User | None:
        """Return a user by primary key, or None if not found."""
        return self._session.get(User, user_id)

    def get_by_email_case_insensitive(self, email: str) -> User | None:
        """Return a user matching the given email case-insensitively."""
        normalized = email.strip().lower()
        statement = select(User).where(func.lower(User.email) == normalized)
        return self._session.execute(statement).scalar_one_or_none()

    def create(self, *, email: str, password_hash: str, role: str) -> User:
        """Persist a new user and return the refreshed ORM entity."""
        user = User(
            email=email,
            password_hash=password_hash,
            role=role,
        )
        self._session.add(user)
        try:
            self._session.commit()
        except IntegrityError as exc:
            self._session.rollback()
            raise DuplicateEmailIntegrityError("Duplicate user email.") from exc
        self._session.refresh(user)
        return user
