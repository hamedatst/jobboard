"""Use cases of the identity module (service layer, internal)."""

from collections.abc import Collection

from sqlalchemy.orm import Session

from identity.domain import (
    InvalidAccessTokenError,
    InvalidCredentialsError,
    IssuedAccessToken,
    Role,
    User,
)
from identity.passwords import PasswordHasher
from identity.repository import UserRepository
from identity.tokens import AccessTokenService


class IdentityService:
    """Registration, login and authentication of access tokens.

    The session is the unit of work: this service decides when to commit.
    """

    def __init__(
        self,
        session: Session,
        passwords: PasswordHasher,
        tokens: AccessTokenService,
    ) -> None:
        self._session = session
        self._users = UserRepository(session)
        self._passwords = passwords
        self._tokens = tokens

    def register(self, *, email: str, password: str, role: Role) -> User:
        """Create an account; the email address must be unique ignoring case."""
        user = self._users.add(
            email=email,
            password_hash=self._passwords.hash(password),
            role=role,
        )
        self._session.commit()
        return user

    def login(self, *, email: str, password: str) -> IssuedAccessToken:
        """Verify the credentials and issue an access token."""
        credentials = self._users.get_credentials_by_email(email)
        if credentials is None:
            self._passwords.verify_against_dummy(password)
            raise InvalidCredentialsError
        if not self._passwords.verify(credentials.password_hash, password):
            raise InvalidCredentialsError

        if self._passwords.needs_rehash(credentials.password_hash):
            self._users.update_password_hash(credentials.user.id, self._passwords.hash(password))
            self._session.commit()
        return self._tokens.issue(credentials.user.id)

    def authenticate(self, token: str) -> User:
        """Return the account identified by a valid access token."""
        user = self._users.get_by_id(self._tokens.verify(token))
        if user is None:  # e.g. the database was reset after the token was issued
            raise InvalidAccessTokenError
        return user


class UserDirectory:
    """Read access to accounts for other modules (exported by ``identity.public``).

    Returns plain ``User`` objects (no credentials) and shares the caller's
    session.
    """

    def __init__(self, session: Session) -> None:
        self._users = UserRepository(session)

    def get_many(self, user_ids: Collection[int]) -> dict[int, User]:
        """The existing accounts among ``user_ids``, by id."""
        return self._users.get_many(user_ids)
