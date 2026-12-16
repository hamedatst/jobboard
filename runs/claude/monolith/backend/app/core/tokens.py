"""Signed, expiring access tokens (JSON Web Tokens signed with HS256)."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt

ALGORITHM = "HS256"
_REQUIRED_CLAIMS = ["sub", "iat", "exp"]


def _utc_now() -> datetime:
    return datetime.now(UTC)


class InvalidAccessTokenError(Exception):
    """The token is malformed, has an invalid signature, has expired, or lacks claims."""


@dataclass(frozen=True, slots=True)
class IssuedAccessToken:
    token: str
    expires_in_seconds: int


class AccessTokenCodec:
    """Issues and verifies stateless access tokens that identify a user.

    Tokens carry only the user id (``sub``), the issue time (``iat``), and the expiry time
    (``exp``). The user's current role is loaded from the database on every request, so
    tokens never grant a role the account no longer has. Tokens cannot be revoked before
    they expire; logout is handled by the client discarding its token (SRS).
    """

    def __init__(
        self,
        secret_key: str,
        lifetime: timedelta,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._secret_key = secret_key
        self._lifetime = lifetime
        self._clock = clock

    def issue(self, user_id: int) -> IssuedAccessToken:
        issued_at = self._clock()
        claims = {"sub": str(user_id), "iat": issued_at, "exp": issued_at + self._lifetime}
        token = jwt.encode(claims, self._secret_key, algorithm=ALGORITHM)
        return IssuedAccessToken(token, int(self._lifetime.total_seconds()))

    def read_user_id(self, token: str) -> int:
        """Return the user id of a valid token, or raise ``InvalidAccessTokenError``."""
        try:
            # Pinning the algorithm rejects unsigned ("none") and differently signed tokens.
            claims = jwt.decode(
                token,
                self._secret_key,
                algorithms=[ALGORITHM],
                options={"require": _REQUIRED_CLAIMS},
            )
        except jwt.InvalidTokenError as error:
            raise InvalidAccessTokenError from error

        subject = claims["sub"]
        if not (isinstance(subject, str) and subject.isascii() and subject.isdecimal()):
            raise InvalidAccessTokenError
        return int(subject)
