"""Service layer for account registration, authentication, and authorization."""

from dataclasses import dataclass
from typing import Literal, Protocol

from app.core.security import (
    InvalidAccessTokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_dummy_password,
    verify_password,
)
from app.db.models import User, UserRole
from app.services.exceptions import (
    AuthenticationError,
    AuthorizationError,
    DuplicateEmailError,
    InvalidCredentialsError,
)


class UserRepositoryProtocol(Protocol):
    """Data access contract required by AuthService."""

    def get_by_id(self, user_id: int) -> User | None:
        """Retrieve a user by primary key."""
        ...

    def get_by_email(self, email: str) -> User | None:
        """Retrieve a user matching the email address case-insensitively."""
        ...

    def create_user(self, email: str, password_hash: str, role: UserRole) -> User:
        """Persist a new user account."""
        ...


@dataclass(frozen=True, slots=True)
class AuthTokenResult:
    """Issued access token and authenticated user returned by login."""

    access_token: str
    token_type: Literal["bearer"]
    expires_in: int
    user: User


class AuthService:
    """Implements registration, login, token lookup, and role enforcement."""

    def __init__(
        self,
        repository: UserRepositoryProtocol,
        jwt_secret_key: str,
        access_token_expire_minutes: int,
    ) -> None:
        self._repository = repository
        self._jwt_secret_key = jwt_secret_key
        self._access_token_expire_minutes = access_token_expire_minutes

    def register_user(self, email: str, password: str, role: UserRole) -> User:
        """Register a new Candidate or Employer account with a hashed password."""
        normalized_email = email.strip().lower()
        existing = self._repository.get_by_email(normalized_email)
        if existing is not None:
            raise DuplicateEmailError("An account with this email already exists.")

        password_hash = hash_password(password)
        return self._repository.create_user(
            email=normalized_email,
            password_hash=password_hash,
            role=role,
        )

    def authenticate_user(self, email: str, password: str) -> AuthTokenResult:
        """Validate user credentials and issue a signed JWT access token."""
        normalized_email = email.strip().lower()
        user = self._repository.get_by_email(normalized_email)
        if user is None:
            verify_dummy_password(password)
            raise InvalidCredentialsError("Invalid email or password.")

        if not verify_password(password, user.password_hash):
            raise InvalidCredentialsError("Invalid email or password.")

        user_role = UserRole(user.role)
        access_token, expires_in = create_access_token(
            user_id=user.id,
            role=user_role,
            secret_key=self._jwt_secret_key,
            expires_minutes=self._access_token_expire_minutes,
        )
        return AuthTokenResult(
            access_token=access_token,
            token_type="bearer",
            expires_in=expires_in,
            user=user,
        )

    def get_current_user(self, token: str) -> User:
        """Validate a bearer token and resolve the corresponding active User."""
        try:
            claims = decode_access_token(token=token, secret_key=self._jwt_secret_key)
        except InvalidAccessTokenError as exc:
            raise AuthenticationError("Invalid or expired access token.") from exc

        user = self._repository.get_by_id(claims.user_id)
        if user is None:
            raise AuthenticationError("Authenticated user account no longer exists.")

        if UserRole(user.role) != claims.role:
            raise AuthenticationError("Token role claim no longer matches user account.")

        return user

    def ensure_role(self, user: User, allowed_roles: tuple[UserRole, ...]) -> User:
        """Verify that the authenticated user holds one of the allowed roles."""
        if UserRole(user.role) not in allowed_roles:
            raise AuthorizationError("You do not have permission to perform this action.")
        return user
