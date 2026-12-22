"""Account use cases: registration, login and current-user lookup."""

from dataclasses import dataclass

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User
from app.domain import Role
from app.events.catalog import user_registered
from app.repositories.outbox import OutboxRepository
from app.repositories.users import UserRepository
from app.security.passwords import PasswordHasher
from app.security.tokens import AccessTokenIssuer, IssuedToken


class EmailAlreadyRegisteredError(Exception):
    """Another account already uses this email address (compared case-insensitively)."""


class InvalidCredentialsError(Exception):
    """Unknown email or wrong password; deliberately not distinguished."""


class AccountNotFoundError(Exception):
    """A valid token refers to an account that does not exist."""


@dataclass(frozen=True)
class LoginResult:
    user: User
    token: IssuedToken


class AccountService:
    def __init__(
        self,
        session: AsyncSession,
        hasher: PasswordHasher,
        issuer: AccessTokenIssuer,
        *,
        producer: str,
    ) -> None:
        self._session = session
        self._users = UserRepository(session)
        self._outbox = OutboxRepository(session)
        self._hasher = hasher
        self._issuer = issuer
        self._producer = producer

    async def register(self, *, email: str, password: str, role: Role) -> User:
        """Create an account and publish ``user.registered`` in the same transaction."""
        password_hash = await self._hasher.hash(password)
        try:
            async with self._session.begin():
                if await self._users.find_by_email(email) is not None:
                    raise EmailAlreadyRegisteredError
                user = await self._users.add(email=email, password_hash=password_hash, role=role)
                self._outbox.add(
                    user_registered(
                        user_id=user.id, email=user.email, role=role, producer=self._producer
                    )
                )
        except IntegrityError as exc:  # a concurrent registration won the race
            raise EmailAlreadyRegisteredError from exc
        return user

    async def login(self, *, email: str, password: str) -> LoginResult:
        user = await self._users.find_by_email(email)
        if user is None:
            await self._hasher.verify_against_dummy(password)
            raise InvalidCredentialsError
        if not await self._hasher.verify(user.password_hash, password):
            raise InvalidCredentialsError
        return LoginResult(user=user, token=self._issuer.issue(user.id, Role(user.role)))

    async def get_account(self, user_id: int) -> User:
        user = await self._users.get(user_id)
        if user is None:
            raise AccountNotFoundError
        return user
