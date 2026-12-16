"""Data access for user accounts."""

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import User
from app.db.models.user import EMAIL_LOWER_UNIQUE_INDEX
from app.domain.enums import UserRole
from app.domain.errors import EmailAlreadyRegisteredError


def _violated_constraint(error: IntegrityError) -> str | None:
    diagnostics = getattr(error.orig, "diag", None)
    constraint_name = getattr(diagnostics, "constraint_name", None)
    return constraint_name if isinstance(constraint_name, str) else None


class UserRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: int) -> User | None:
        return self._session.get(User, user_id)

    def get_by_email(self, email: str) -> User | None:
        """Find an account by email address, ignoring case.

        ``lower(email)`` matches the expression of the unique index, so the lookup uses it.
        """
        statement = select(User).where(func.lower(User.email) == func.lower(email))
        return self._session.scalars(statement).one_or_none()

    def add(self, *, email: str, password_hash: str, role: UserRole) -> User:
        """Insert a new account and assign its id; the caller commits the transaction.

        The insert runs in a savepoint. If a concurrent registration claimed the same email
        address first, the unique index rejects it and only the savepoint is rolled back.
        """
        user = User(email=email, password_hash=password_hash, role=role)
        try:
            with self._session.begin_nested():
                self._session.add(user)
        except IntegrityError as error:
            if _violated_constraint(error) == EMAIL_LOWER_UNIQUE_INDEX:
                raise EmailAlreadyRegisteredError from error
            raise
        return user
