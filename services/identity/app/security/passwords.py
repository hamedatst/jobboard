"""Password hashing with Argon2id (argon2-cffi defaults, RFC 9106 low-memory profile)."""

import asyncio

from argon2 import PasswordHasher as Argon2Hasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError


class PasswordHasher:
    """Hashes and verifies passwords off the event loop (Argon2 is deliberately slow)."""

    def __init__(self, hasher: Argon2Hasher | None = None) -> None:
        self._hasher = hasher or Argon2Hasher()
        self._dummy_hash: str | None = None

    async def hash(self, password: str) -> str:
        return await asyncio.to_thread(self._hasher.hash, password)

    async def verify(self, password_hash: str, password: str) -> bool:
        try:
            return await asyncio.to_thread(self._hasher.verify, password_hash, password)
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            return False

    async def verify_against_dummy(self, password: str) -> None:
        """Spend the same time as a real verification, for unknown accounts.

        Keeps "unknown email" and "wrong password" indistinguishable by response time.
        """
        if self._dummy_hash is None:
            self._dummy_hash = await self.hash("dummy-password-for-timing-equalisation")
        await self.verify(self._dummy_hash, password)
