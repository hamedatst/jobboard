"""Account registration, login, and access-token authentication use cases."""

from typing import Protocol

from app.core.passwords import PasswordHasher
from app.core.tokens import AccessTokenCodec, InvalidAccessTokenError, IssuedAccessToken
from app.db.models import User
from app.domain.enums import UserRole
from app.domain.errors import (
    AuthenticationRequiredError,
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
)


class UserStore(Protocol):
    """The user data access operations this service needs."""

    def get_by_id(self, user_id: int) -> User | None: ...

    def get_by_email(self, email: str) -> User | None: ...

    def add(self, *, email: str, password_hash: str, role: UserRole) -> User: ...


class Transaction(Protocol):
    def commit(self) -> None: ...


class AuthService:
    def __init__(
        self,
        users: UserStore,
        transaction: Transaction,
        passwords: PasswordHasher,
        tokens: AccessTokenCodec,
    ) -> None:
        self._users = users
        self._transaction = transaction
        self._passwords = passwords
        self._tokens = tokens

    def register(self, *, email: str, password: str, role: UserRole) -> User:
        """Create an account with a hashed password.

        Raises ``EmailAlreadyRegisteredError`` if the email address is taken, ignoring case.
        """
        if self._users.get_by_email(email) is not None:
            raise EmailAlreadyRegisteredError
        user = self._users.add(
            email=email,
            password_hash=self._passwords.hash(password),
            role=role,
        )
        self._transaction.commit()
        return user

    def log_in(self, *, email: str, password: str) -> IssuedAccessToken:
        """Issue an access token for valid credentials.

        Raises ``InvalidCredentialsError`` without revealing whether the email is registered.
        """
        user = self._users.get_by_email(email)
        if user is None:
            self._passwords.spend_verification_time(password)
            raise InvalidCredentialsError
        if not self._passwords.verify(user.password_hash, password):
            raise InvalidCredentialsError
        return self._tokens.issue(user.id)

    def authenticate(self, access_token: str) -> User:
        """Return the user identified by a valid, unexpired access token.

        Raises ``AuthenticationRequiredError`` for invalid or expired tokens and for tokens
        whose account no longer exists.
        """
        try:
            user_id = self._tokens.read_user_id(access_token)
        except InvalidAccessTokenError as error:
            raise AuthenticationRequiredError from error
        user = self._users.get_by_id(user_id)
        if user is None:
            raise AuthenticationRequiredError
        return user
