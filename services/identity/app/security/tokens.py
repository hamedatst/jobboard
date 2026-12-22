"""Access tokens: EdDSA-signed JWTs issued by the Identity service.

The Identity service signs with its private key; every service verifies locally with the
public key, so no service needs to call the Identity service to authenticate a request.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

from app.domain import Role

ALGORITHM = "EdDSA"
REQUIRED_CLAIMS = ["sub", "role", "iat", "exp", "iss", "aud"]


class InvalidAccessTokenError(Exception):
    """The token is malformed, expired, or not signed by the Identity service."""


@dataclass(frozen=True)
class Principal:
    """The authenticated caller, as asserted by a valid access token."""

    user_id: int
    role: Role


@dataclass(frozen=True)
class IssuedToken:
    value: str
    expires_at: datetime
    expires_in: int  # seconds


def _utc_now() -> datetime:
    return datetime.now(UTC)


class AccessTokenIssuer:
    def __init__(
        self,
        private_key: Ed25519PrivateKey,
        *,
        issuer: str,
        audience: str,
        ttl: timedelta,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._private_key = private_key
        self._issuer = issuer
        self._audience = audience
        self._ttl = ttl
        self._clock = clock

    def issue(self, user_id: int, role: Role) -> IssuedToken:
        issued_at = self._clock().replace(microsecond=0)
        expires_at = issued_at + self._ttl
        claims = {
            "sub": str(user_id),
            "role": role.value,
            "iat": issued_at,
            "exp": expires_at,
            "iss": self._issuer,
            "aud": self._audience,
        }
        value = jwt.encode(claims, self._private_key, algorithm=ALGORITHM)
        return IssuedToken(
            value=value,
            expires_at=expires_at,
            expires_in=int(self._ttl.total_seconds()),
        )


class AccessTokenVerifier:
    def __init__(
        self,
        public_key: Ed25519PublicKey,
        *,
        issuer: str,
        audience: str,
        leeway: timedelta = timedelta(seconds=10),
    ) -> None:
        self._public_key = public_key
        self._issuer = issuer
        self._audience = audience
        self._leeway = leeway

    def verify(self, token: str) -> Principal:
        try:
            claims = jwt.decode(
                token,
                self._public_key,
                algorithms=[ALGORITHM],
                audience=self._audience,
                issuer=self._issuer,
                leeway=self._leeway,
                options={"require": REQUIRED_CLAIMS},
            )
        except jwt.PyJWTError as exc:
            raise InvalidAccessTokenError(str(exc)) from exc

        subject, role = claims["sub"], claims["role"]
        if not (isinstance(subject, str) and subject.isdigit() and int(subject) > 0):
            raise InvalidAccessTokenError("Invalid subject claim")
        try:
            return Principal(user_id=int(subject), role=Role(role))
        except ValueError as exc:
            raise InvalidAccessTokenError("Invalid role claim") from exc
