"""Password hashing with Argon2id (service-layer helper, internal)."""

from functools import cached_property

from argon2 import PasswordHasher as Argon2Hasher
from argon2.exceptions import InvalidHashError, VerificationError


class PasswordHasher:
    """Hashes and verifies passwords; plaintext passwords are never stored.

    Uses argon2-cffi's defaults (Argon2id, RFC 9106 recommended parameters) and
    a random salt per password.
    """

    def __init__(self) -> None:
        self._argon2 = Argon2Hasher()

    def hash(self, password: str) -> str:
        return self._argon2.hash(password)

    def verify(self, password_hash: str, password: str) -> bool:
        try:
            return self._argon2.verify(password_hash, password)
        except (VerificationError, InvalidHashError):
            return False

    def needs_rehash(self, password_hash: str) -> bool:
        """Whether the hash was created with outdated parameters."""
        return self._argon2.check_needs_rehash(password_hash)

    def verify_against_dummy(self, password: str) -> None:
        """Spend the same time as a real verification (for unknown email addresses).

        This keeps response times similar whether or not an account exists, so
        login timing does not reveal registered email addresses.
        """
        self.verify(self._dummy_hash, password)

    @cached_property
    def _dummy_hash(self) -> str:
        return self._argon2.hash("timing-equalization-only")


password_hasher = PasswordHasher()
