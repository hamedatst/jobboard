"""Password hashing with Argon2id."""

from functools import cached_property

from argon2 import PasswordHasher as Argon2PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError


class PasswordHasher:
    """Hashes and verifies passwords; plaintext passwords are never stored.

    Uses Argon2id with argon2-cffi's defaults (RFC 9106 "low memory" profile: 64 MiB,
    3 iterations, parallelism 4, 16-byte random salt). The encoded hash records its own
    parameters, so they can be raised later without invalidating existing hashes.
    """

    def __init__(self, hasher: Argon2PasswordHasher | None = None) -> None:
        self._hasher = hasher or Argon2PasswordHasher()

    def hash(self, password: str) -> str:
        return self._hasher.hash(password)

    def verify(self, password_hash: str, password: str) -> bool:
        """Return whether ``password`` matches; malformed hashes never match."""
        try:
            return self._hasher.verify(password_hash, password)
        except (VerificationError, InvalidHashError):
            return False

    def spend_verification_time(self, password: str) -> None:
        """Do the work of one verification without a stored hash.

        Called when no account matches a login attempt, so that unknown and known email
        addresses take a similar time to reject and cannot be told apart by timing.
        """
        self.verify(self._reference_hash, password)

    @cached_property
    def _reference_hash(self) -> str:
        return self._hasher.hash("reference password used only to equalise timing")
