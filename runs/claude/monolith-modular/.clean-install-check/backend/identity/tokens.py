"""Access tokens: signed JWTs (HS256) with a fixed lifetime (internal).

Claims: ``sub`` (user id), ``iat`` (issued at), ``exp`` (expiry), ``iss``
(``jobboard``). Tokens are stateless; logging out discards the token on the
client, and a token stays valid until it expires.
"""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import jwt

from identity.domain import InvalidAccessTokenError, IssuedAccessToken
from shared.config import AccessTokenSettings

ALGORITHM = "HS256"
ISSUER = "jobboard"
REQUIRED_CLAIMS = ["exp", "iat", "iss", "sub"]


def _utc_now() -> datetime:
    return datetime.now(UTC)


class AccessTokenService:
    """Issues and verifies access tokens with the configured key and lifetime."""

    def __init__(
        self, settings: AccessTokenSettings, clock: Callable[[], datetime] = _utc_now
    ) -> None:
        self._secret = settings.access_token_secret.get_secret_value()
        self._lifetime = timedelta(minutes=settings.access_token_expire_minutes)
        self._clock = clock

    def issue(self, user_id: int) -> IssuedAccessToken:
        issued_at = self._clock()
        claims = {
            "sub": str(user_id),
            "iat": issued_at,
            "exp": issued_at + self._lifetime,
            "iss": ISSUER,
        }
        token = jwt.encode(claims, self._secret, algorithm=ALGORITHM)
        return IssuedAccessToken(value=token, expires_in=int(self._lifetime.total_seconds()))

    def verify(self, token: str) -> int:
        """Return the user id of a valid token; raise for any invalid token."""
        try:
            claims = jwt.decode(
                token,
                self._secret,
                algorithms=[ALGORITHM],
                issuer=ISSUER,
                options={"require": REQUIRED_CLAIMS},
            )
        except jwt.PyJWTError as error:
            raise InvalidAccessTokenError from error
        subject = claims["sub"]
        if not isinstance(subject, str) or not subject.isdigit():
            raise InvalidAccessTokenError
        return int(subject)
