from dataclasses import dataclass
from typing import Literal
from uuid import UUID

import jwt

TOKEN_ISSUER = "jobboard-identity"
UserRole = Literal["Candidate", "Employer"]


class TokenValidationError(Exception):
    """Raised when a bearer token fails local verification."""


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: UUID
    email: str
    role: UserRole


class LocalTokenVerifier:
    """Validates Identity-issued JWT access tokens locally without calling Identity."""

    def __init__(self, *, secret: str, algorithm: str = "HS256") -> None:
        self._secret = secret
        self._algorithm = algorithm

    def verify(self, token: str) -> AuthenticatedUser:
        try:
            claims = jwt.decode(
                token,
                self._secret,
                algorithms=[self._algorithm],
                issuer=TOKEN_ISSUER,
                options={"require": ["sub", "email", "role", "exp", "iat", "iss"]},
            )
            user_id = UUID(str(claims["sub"]))
            email = str(claims["email"])
            role = str(claims["role"])
        except (jwt.PyJWTError, ValueError, KeyError, TypeError) as exc:
            raise TokenValidationError("Invalid or expired access token.") from exc

        if role not in ("Candidate", "Employer"):
            raise TokenValidationError("Invalid token role claim.")

        return AuthenticatedUser(
            user_id=user_id,
            email=email,
            role=role,  # type: ignore[arg-type]
        )
