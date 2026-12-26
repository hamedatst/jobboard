"""Use cases and business rules for the `identity` module."""

from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from identity.data import repository
from identity.data.models import User
from identity.data.repository import DuplicateEmailError
from identity.service.security import (
    hash_password,
    issue_access_token,
    verify_dummy_password,
    verify_password,
)
from identity.service.types import LoginResult, UserAccount, UserRole, UserSummary
from shared.config import Settings
from shared.errors import ConflictError, UnauthorizedError
from shared.security import AuthenticatedPrincipal

MIN_PASSWORD_LENGTH = 8


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _to_user_account(user: User) -> UserAccount:
    return UserAccount(
        id=user.id,
        email=user.email,
        role=UserRole(user.role),
        created_at=_ensure_utc(user.created_at),
    )


def _to_user_summary(user: User) -> UserSummary:
    return UserSummary(
        id=user.id,
        email=user.email,
        role=UserRole(user.role),
    )


def register_user(
    db: Session,
    *,
    email: str,
    password: str,
    role: UserRole,
) -> UserAccount:
    """Register a new Candidate or Employer account with case-insensitive email uniqueness."""
    cleaned_email = email.strip()
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters long.")

    existing = repository.get_user_by_email_ci(db, cleaned_email)
    if existing is not None:
        raise ConflictError("An account with this email address already exists.")

    password_hash = hash_password(password)
    try:
        created = repository.create_user(
            db,
            email=cleaned_email,
            password_hash=password_hash,
            role=role.value,
        )
    except DuplicateEmailError as exc:
        raise ConflictError("An account with this email address already exists.") from exc

    return _to_user_account(created)


def authenticate_user(
    db: Session,
    *,
    email: str,
    password: str,
    settings: Settings | None = None,
) -> LoginResult:
    """Validate credentials and issue a signed JWT access token."""
    user = repository.get_user_by_email_ci(db, email.strip())
    if user is None:
        verify_dummy_password(password)
        raise UnauthorizedError("Invalid email or password.")

    if not verify_password(password, user.password_hash):
        raise UnauthorizedError("Invalid email or password.")

    access_token = issue_access_token(
        user_id=user.id,
        email=user.email,
        role=user.role,
        settings=settings,
    )
    return LoginResult(access_token=access_token, user=_to_user_account(user))


def get_current_user(db: Session, *, principal: AuthenticatedPrincipal) -> UserAccount:
    """Resolve the currently authenticated user from the database."""
    user = repository.get_user_by_id(db, principal.user_id)
    if user is None:
        raise UnauthorizedError("Authenticated user account was not found.")
    return _to_user_account(user)


def get_user_summary(db: Session, user_id: int) -> UserSummary | None:
    """Look up a public user summary by ID for cross-module consumers."""
    user = repository.get_user_by_id(db, user_id)
    if user is None:
        return None
    return _to_user_summary(user)


def get_user_summaries(db: Session, user_ids: Sequence[int]) -> dict[int, UserSummary]:
    """Batch-load public user summaries keyed by user ID for cross-module consumers."""
    users = repository.get_users_by_ids(db, user_ids)
    return {user.id: _to_user_summary(user) for user in users}
