"""Application service for user registration, authentication, and authorization."""

from dataclasses import dataclass
from datetime import UTC, datetime

from app.core.security import (
    TokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.db.models.user import User, UserRole
from app.repositories.user_repository import DuplicateEmailIntegrityError, UserRepository
from app.services.exceptions import (
    EmailAlreadyExistsError,
    InsufficientPermissionsError,
    InvalidCredentialsError,
    InvalidTokenError,
)


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    """Safe domain representation of a registered user (never includes password data)."""

    id: int
    email: str
    role: UserRole
    created_at: datetime


@dataclass(frozen=True, slots=True)
class AuthTokenResult:
    """Result returned upon successful user authentication."""

    access_token: str
    token_type: str
    expires_in: int
    user: AuthenticatedUser


def _to_authenticated_user(user: User) -> AuthenticatedUser:
    created_at = user.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=UTC)
    return AuthenticatedUser(
        id=user.id,
        email=user.email,
        role=UserRole(user.role),
        created_at=created_at,
    )


class AuthService:
    """Implements registration, login, token verification, and authorization checks."""

    def __init__(
        self,
        *,
        user_repository: UserRepository,
        secret_key: str,
        access_token_expire_minutes: int,
    ) -> None:
        self._user_repository = user_repository
        self._secret_key = secret_key
        self._access_token_expire_minutes = access_token_expire_minutes

    def register(self, *, email: str, password: str, role: UserRole | str) -> AuthenticatedUser:
        """Register a new Candidate or Employer account with case-insensitive unique email."""
        resolved_role = role if isinstance(role, UserRole) else UserRole(role)
        normalized_email = email.strip().lower()
        existing = self._user_repository.get_by_email_case_insensitive(normalized_email)
        if existing is not None:
            raise EmailAlreadyExistsError("An account with this email address already exists.")

        password_hash = hash_password(password)
        try:
            user = self._user_repository.create(
                email=normalized_email,
                password_hash=password_hash,
                role=resolved_role.value,
            )
        except DuplicateEmailIntegrityError as exc:
            raise EmailAlreadyExistsError(
                "An account with this email address already exists."
            ) from exc

        return _to_authenticated_user(user)

    def login(self, *, email: str, password: str) -> AuthTokenResult:
        """Authenticate a user by email and password and issue a signed access token."""
        normalized_email = email.strip().lower()
        user = self._user_repository.get_by_email_case_insensitive(normalized_email)
        if user is None or not verify_password(password, user.password_hash):
            raise InvalidCredentialsError("Invalid email or password.")

        access_token, expires_in = create_access_token(
            user_id=user.id,
            role=user.role,
            secret_key=self._secret_key,
            expires_minutes=self._access_token_expire_minutes,
        )
        return AuthTokenResult(
            access_token=access_token,
            token_type="bearer",
            expires_in=expires_in,
            user=_to_authenticated_user(user),
        )

    def get_current_user_from_token(self, token: str) -> AuthenticatedUser:
        """Verify an access token and load the corresponding user record."""
        try:
            payload = decode_access_token(token, secret_key=self._secret_key)
        except TokenError as exc:
            raise InvalidTokenError("Invalid or expired authentication credentials.") from exc

        user = self._user_repository.get_by_id(payload.user_id)
        if user is None:
            raise InvalidTokenError("Invalid or expired authentication credentials.")

        return _to_authenticated_user(user)

    @staticmethod
    def ensure_role(
        user: AuthenticatedUser,
        allowed_roles: tuple[UserRole | str, ...],
    ) -> None:
        """Ensure the authenticated user holds one of the allowed roles."""
        allowed_values = {
            role.value if isinstance(role, UserRole) else role for role in allowed_roles
        }
        if user.role.value not in allowed_values:
            raise InsufficientPermissionsError(
                "You do not have permission to perform this action."
            )

    @staticmethod
    def ensure_owner(*, actor_id: int, owner_id: int) -> None:
        """Ensure the authenticated user owns the target resource."""
        if actor_id != owner_id:
            raise InsufficientPermissionsError(
                "You do not have permission to access or modify this resource."
            )
