"""Data-access repository for the `identity` module (owns the `users` table)."""

from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from identity.data.models import User


class DuplicateEmailError(Exception):
    """Raised when attempting to insert a user with an already-registered email."""


def get_user_by_id(db: Session, user_id: int) -> User | None:
    """Fetch a user record by primary key."""
    return db.get(User, user_id)


def get_users_by_ids(db: Session, user_ids: Sequence[int]) -> list[User]:
    """Fetch multiple user records by primary keys."""
    if not user_ids:
        return []
    stmt = select(User).where(User.id.in_(set(user_ids)))
    return list(db.scalars(stmt).all())


def get_user_by_email_ci(db: Session, email: str) -> User | None:
    """Fetch a user record matching an email address case-insensitively."""
    normalized = email.strip().lower()
    stmt = select(User).where(func.lower(User.email) == normalized)
    return db.scalar(stmt)


def create_user(db: Session, *, email: str, password_hash: str, role: str) -> User:
    """Persist a new user row, enforcing case-insensitive email uniqueness."""
    user = User(
        email=email,
        password_hash=password_hash,
        role=role,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateEmailError("Email address is already registered.") from exc
    db.refresh(user)
    return user
