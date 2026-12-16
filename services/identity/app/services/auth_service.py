from dataclasses import dataclass

from app.core.security import PasswordHasher, TokenService, TokenValidationError
from app.db.models import User
from app.repositories.user_repository import DuplicateEmailRepositoryError, UserRepository

ALLOWED_ROLES = frozenset({"Candidate", "Employer"})


class DuplicateEmailError(Exception):
    """Raised when attempting to register with an already-registered email address."""


class InvalidCredentialsError(Exception):
    """Raised when login credentials are invalid."""


class InvalidAccessTokenError(Exception):
    """Raised when a bearer token is invalid, expired, or references a missing user."""


@dataclass(frozen=True)
class LoginResult:
    access_token: str
    expires_in: int
    user: User


class AuthService:
    """Use-case layer for registration, login, and current-user lookup."""

    def __init__(
        self,
        *,
        user_repository: UserRepository,
        password_hasher: PasswordHasher,
        token_service: TokenService,
    ) -> None:
        self._user_repository = user_repository
        self._password_hasher = password_hasher
        self._token_service = token_service

    def register(self, *, email: str, password: str, role: str) -> User:
        normalized_email = email.strip().lower()
        if role not in ALLOWED_ROLES:
            raise ValueError("Role must be Candidate or Employer")

        if self._user_repository.get_by_email(normalized_email) is not None:
            raise DuplicateEmailError("An account with this email address already exists.")

        password_hash = self._password_hasher.hash_password(password)
        try:
            return self._user_repository.create(
                email=normalized_email,
                password_hash=password_hash,
                role=role,
            )
        except DuplicateEmailRepositoryError as exc:
            raise DuplicateEmailError("An account with this email address already exists.") from exc

    def login(self, *, email: str, password: str) -> LoginResult:
        normalized_email = email.strip().lower()
        user = self._user_repository.get_by_email(normalized_email)
        if user is None:
            self._password_hasher.verify_dummy(password)
            raise InvalidCredentialsError("Invalid email or password.")

        if not self._password_hasher.verify_password(password, user.password_hash):
            raise InvalidCredentialsError("Invalid email or password.")

        access_token, expires_in = self._token_service.create_access_token(
            user_id=user.id,
            email=user.email,
            role=user.role,
        )
        return LoginResult(
            access_token=access_token,
            expires_in=expires_in,
            user=user,
        )

    def get_current_user(self, token: str) -> User:
        try:
            payload = self._token_service.decode_access_token(token)
        except TokenValidationError as exc:
            raise InvalidAccessTokenError("Invalid or expired access token.") from exc

        user = self._user_repository.get_by_id(payload.user_id)
        if user is None:
            raise InvalidAccessTokenError("Invalid or expired access token.")
        return user
