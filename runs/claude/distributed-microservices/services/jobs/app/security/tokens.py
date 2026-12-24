"""Local verification of access tokens issued by the Identity service.

Tokens are EdDSA-signed JWTs (see the README section "Access tokens"). They are verified with
the Identity service's public key, so this service never calls the Identity service to
authenticate a request. The claim rules mirror ``services/identity/app/security/tokens.py``.
"""

from dataclasses import dataclass
from datetime import timedelta

import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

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
