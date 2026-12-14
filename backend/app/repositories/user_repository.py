"""Data access repository for User entities."""

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import User, UserRole
from app.services.exceptions import DuplicateEmailError


class UserRepository:
    """Encapsulates persistence operations for user accounts."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: int) -> User | None:
        """Retrieve a user by primary key."""
        statement = select(User).where(User.id == user_id)
        return self._session.scalar(statement)

    def get_by_email(self, email: str) -> User | None:
        """Retrieve a user matching the email address case-insensitively."""
        normalized_email = email.strip().lower()
        statement = select(User).where(func.lower(User.email) == normalized_email)
        return self._session.scalar(statement)

    def create_user(self, email: str, password_hash: str, role: UserRole) -> User:
        """Persist a new user account and enforce unique email constraint."""
        user = User(
            email=email.strip().lower(),
            password_hash=password_hash,
            role=role.value,
        )
        self._session.add(user)
        try:
            self._session.commit()
        except IntegrityError as exc:
            self._session.rollback()
            raise DuplicateEmailError("An account with this email already exists.") from exc
        self._session.refresh(user)
        return user
