from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
from argon2 import PasswordHasher as Argon2PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

TOKEN_ISSUER = "jobboard-identity"


class TokenValidationError(Exception):
    """Raised when an access token is missing, malformed, tampered, or expired."""


@dataclass(frozen=True)
class TokenPayload:
    user_id: UUID
    email: str
    role: str
    expires_at: datetime


class PasswordHasher:
    """Secure password hashing backed by Argon2id."""

    def __init__(self) -> None:
        self._hasher = Argon2PasswordHasher()
        self._dummy_hash = self._hasher.hash("dummy-password-for-timing-mitigation")

    def hash_password(self, password: str) -> str:
        return self._hasher.hash(password)

    def verify_password(self, password: str, password_hash: str) -> bool:
        try:
            return self._hasher.verify(password_hash, password)
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            return False

    def verify_dummy(self, password: str) -> None:
        self.verify_password(password, self._dummy_hash)


class TokenService:
    """Issues and validates signed JWT access tokens for JobBoard accounts."""

    def __init__(
        self,
        *,
        secret: str,
        algorithm: str = "HS256",
        expire_minutes: int = 60,
    ) -> None:
        self._secret = secret
        self._algorithm = algorithm
        self._expire_minutes = expire_minutes

    def create_access_token(
        self,
        *,
        user_id: UUID,
        email: str,
        role: str,
        now: datetime | None = None,
    ) -> tuple[str, int]:
        issued_at = now or datetime.now(UTC)
        expires_in_seconds = self._expire_minutes * 60
        expires_at = issued_at + timedelta(seconds=expires_in_seconds)
        claims = {
            "sub": str(user_id),
            "email": email,
            "role": role,
            "iss": TOKEN_ISSUER,
            "jti": str(uuid4()),
            "iat": int(issued_at.timestamp()),
            "exp": int(expires_at.timestamp()),
        }
        token = jwt.encode(claims, self._secret, algorithm=self._algorithm)
        return token, expires_in_seconds

    def decode_access_token(self, token: str) -> TokenPayload:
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
            expires_at = datetime.fromtimestamp(int(claims["exp"]), tz=UTC)
        except (jwt.PyJWTError, ValueError, KeyError, TypeError) as exc:
            raise TokenValidationError("Invalid or expired access token") from exc

        if role not in ("Candidate", "Employer"):
            raise TokenValidationError("Invalid token role claim")

        return TokenPayload(
            user_id=user_id,
            email=email,
            role=role,
            expires_at=expires_at,
        )
