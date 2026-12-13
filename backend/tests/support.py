"""Test doubles and constants shared across backend tests."""

from collections.abc import Callable
from datetime import UTC, datetime

from argon2 import PasswordHasher as Argon2PasswordHasher

from app.core.passwords import PasswordHasher
from app.db.models import User
from app.domain.enums import UserRole
from app.domain.errors import EmailAlreadyRegisteredError

# Nothing listens on the discard port, so connections fail quickly without a real database.
UNREACHABLE_DATABASE_URL = "postgresql://jobboard:not-a-real-secret@127.0.0.1:9/jobboard"

DEFAULT_PASSWORD = "correct horse battery"

# Signatures of the ``register_user`` and ``log_in`` fixtures.
RegisterUser = Callable[..., dict[str, object]]
LogIn = Callable[..., str]

# 64 characters, so tests may also sign HS512 tokens without key-length warnings.
TEST_JWT_SECRET = "test-only-signing-key-" + "0123456789abcdef" * 2 + "0123456789"


def fast_password_hasher() -> PasswordHasher:
    """Argon2id with minimal cost so tests run quickly. Never use outside tests."""
    return PasswordHasher(Argon2PasswordHasher(time_cost=1, memory_cost=8, parallelism=1))


class FakeDatabaseAvailability:
    """Stand-in for the health repository with a switchable result."""

    def __init__(self, available: bool) -> None:
        self.available = available

    def is_database_available(self) -> bool:
        return self.available


class InMemoryUserStore:
    """Stand-in for ``UserRepository`` that mirrors its case-insensitive email rules."""

    def __init__(self) -> None:
        self.users: list[User] = []

    def get_by_id(self, user_id: int) -> User | None:
        return next((user for user in self.users if user.id == user_id), None)

    def get_by_email(self, email: str) -> User | None:
        return self._find_by_email(email)

    def add(self, *, email: str, password_hash: str, role: UserRole) -> User:
        # Like the database's unique index, independent of any earlier lookup.
        if self._find_by_email(email) is not None:
            raise EmailAlreadyRegisteredError
        user = User(
            id=len(self.users) + 1,
            email=email,
            password_hash=password_hash,
            role=role,
            created_at=datetime.now(UTC),
        )
        self.users.append(user)
        return user

    def remove(self, user_id: int) -> None:
        """Simulate an account that disappeared after a token was issued."""
        self.users = [user for user in self.users if user.id != user_id]

    def _find_by_email(self, email: str) -> User | None:
        wanted = email.lower()
        return next((user for user in self.users if user.email.lower() == wanted), None)


class RecordingTransaction:
    def __init__(self) -> None:
        self.commits = 0

    def commit(self) -> None:
        self.commits += 1
