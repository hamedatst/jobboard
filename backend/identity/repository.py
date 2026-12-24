"""Data access for user accounts (data-access layer, internal)."""

from collections.abc import Collection

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from identity.domain import EmailAlreadyRegisteredError, Role, StoredCredentials, User
from identity.models import USERS_EMAIL_UNIQUE_INDEX, UserRecord


def _to_user(record: UserRecord) -> User:
    return User(
        id=record.id,
        email=record.email,
        role=Role(record.role),
        created_at=record.created_at,
    )


class UserRepository:
    """Reads and writes the ``users`` table; returns domain objects only."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: int) -> User | None:
        record = self._session.get(UserRecord, user_id)
        return _to_user(record) if record else None

    def get_many(self, user_ids: Collection[int]) -> dict[int, User]:
        """The existing accounts among ``user_ids``, by id (one query)."""
        if not user_ids:
            return {}
        records = self._session.scalars(select(UserRecord).where(UserRecord.id.in_(set(user_ids))))
        return {record.id: _to_user(record) for record in records}

    def get_credentials_by_email(self, email: str) -> StoredCredentials | None:
        """Look up an account by email address, ignoring letter case."""
        record = self._session.scalar(
            select(UserRecord).where(func.lower(UserRecord.email) == func.lower(email))
        )
        if record is None:
            return None
        return StoredCredentials(user=_to_user(record), password_hash=record.password_hash)

    def add(self, *, email: str, password_hash: str, role: Role) -> User:
        """Insert a new account.

        Raises :class:`EmailAlreadyRegisteredError` when the case-insensitive
        unique index rejects the email address (including concurrent requests).
        """
        record = UserRecord(email=email, password_hash=password_hash, role=role.value)
        self._session.add(record)
        try:
            self._session.flush()
        except IntegrityError as error:
            self._session.rollback()
            if USERS_EMAIL_UNIQUE_INDEX in str(error.orig):
                raise EmailAlreadyRegisteredError from error
            raise
        return _to_user(record)

    def update_password_hash(self, user_id: int, password_hash: str) -> None:
        record = self._session.get_one(UserRecord, user_id)
        record.password_hash = password_hash
        self._session.flush()
