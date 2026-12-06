"""Password storage and short-lived opaque access tokens for one backend process."""

import hashlib
import secrets
import time
from collections import OrderedDict
from threading import Lock

ITERATIONS = 600_000
TOKEN_LIFETIME = 3600


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS)
    return f"pbkdf2_sha256${ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, iterations, salt, expected = encoded.split("$")
        if algorithm != "pbkdf2_sha256" or int(iterations) != ITERATIONS:
            return False
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt), ITERATIONS
        )
        return secrets.compare_digest(actual, bytes.fromhex(expected))
    except ValueError:
        return False


class AccessTokens:
    """Fixed lifetimes keep insertion order equal to expiration order."""

    def __init__(self):
        self._entries: OrderedDict[bytes, tuple[int, float]] = OrderedDict()
        self._lock = Lock()

    def _discard_expired(self, now: float) -> None:
        while self._entries and next(iter(self._entries.values()))[1] <= now:
            self._entries.popitem(last=False)

    def issue(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        with self._lock:
            now = time.monotonic()
            self._discard_expired(now)
            self._entries[hashlib.sha256(token.encode()).digest()] = (
                user_id,
                now + TOKEN_LIFETIME,
            )
        return token

    def lookup(self, token: str) -> int | None:
        with self._lock:
            self._discard_expired(time.monotonic())
            entry = self._entries.get(hashlib.sha256(token.encode()).digest())
            return entry[0] if entry else None
