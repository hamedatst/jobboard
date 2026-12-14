"""Password hashing and JWT access-token utilities."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import lru_cache

import jwt
from jwt import PyJWTError
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.db.models import UserRole

JWT_ALGORITHM = "HS256"

_password_hasher = PasswordHash((Argon2Hasher(),))


class InvalidAccessTokenError(Exception):
    """Raised when a bearer access token is invalid, malformed, or expired."""


@dataclass(frozen=True, slots=True)
class AccessTokenClaims:
    """Validated claims extracted from a JWT access token."""

    user_id: int
    role: UserRole
    expires_at: datetime


@lru_cache(maxsize=1)
def _get_dummy_password_hash() -> str:
    """Generate a dummy Argon2 hash once for constant-work unknown-user checks."""
    return _password_hasher.hash("jobboard-dummy-timing-guard")


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored password hash."""
    return _password_hasher.verify(plain_password, password_hash)


def verify_dummy_password(plain_password: str) -> None:
    """Run Argon2 verification against a dummy hash when an email does not exist."""
    _password_hasher.verify(plain_password, _get_dummy_password_hash())


def create_access_token(
    user_id: int,
    role: UserRole,
    secret_key: str,
    expires_minutes: int,
) -> tuple[str, int]:
    """Create a signed JWT access token and return (token, expires_in_seconds)."""
    issued_at = datetime.now(UTC)
    expires_delta = timedelta(minutes=expires_minutes)
    expires_at = issued_at + expires_delta
    payload = {
        "sub": str(user_id),
        "role": role.value,
        "iat": issued_at,
        "exp": expires_at,
    }
    token = jwt.encode(payload, secret_key, algorithm=JWT_ALGORITHM)
    return token, int(expires_delta.total_seconds())


def decode_access_token(token: str, secret_key: str) -> AccessTokenClaims:
    """Decode and validate a signed JWT access token."""
    try:
        payload = jwt.decode(
            token,
            secret_key,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "role", "iat", "exp"]},
        )
    except PyJWTError as exc:
        raise InvalidAccessTokenError("Invalid or expired access token.") from exc

    raw_sub = payload.get("sub")
    raw_role = payload.get("role")
    raw_exp = payload.get("exp")

    if (
        not isinstance(raw_sub, str)
        or not isinstance(raw_role, str)
        or not isinstance(raw_exp, int)
    ):
        raise InvalidAccessTokenError("Access token claims are malformed.")

    try:
        user_id = int(raw_sub)
        if user_id <= 0:
            raise ValueError("User identifier must be positive.")
        role = UserRole(raw_role)
    except ValueError as exc:
        raise InvalidAccessTokenError("Access token subject or role is invalid.") from exc

    return AccessTokenClaims(
        user_id=user_id,
        role=role,
        expires_at=datetime.fromtimestamp(raw_exp, tz=UTC),
    )
