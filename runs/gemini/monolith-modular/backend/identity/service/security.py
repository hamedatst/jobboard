"""Password hashing and access-token issuance internal to the `identity` module."""

from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from shared.config import Settings, get_settings

_password_hasher = PasswordHasher()
# Precomputed hash used to keep failed lookups closer in timing to valid-email checks.
_DUMMY_PASSWORD_HASH = _password_hasher.hash("jobboard-timing-baseline-password")


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def verify_dummy_password(plain_password: str) -> None:
    """Run a constant-cost verification when an account email is not found."""
    verify_password(plain_password, _DUMMY_PASSWORD_HASH)


def issue_access_token(
    *,
    user_id: int,
    email: str,
    role: str,
    settings: Settings | None = None,
    expires_delta: timedelta | None = None,
) -> str:
    """Issue a signed JWT access token according to the configured expiration policy."""
    active_settings = settings or get_settings()
    now = datetime.now(UTC)
    lifetime = expires_delta or timedelta(minutes=active_settings.access_token_expire_minutes)
    payload = {
        "sub": str(user_id),
        "email": email,
        "role": role,
        "iat": now,
        "exp": now + lifetime,
    }
    return jwt.encode(
        payload,
        active_settings.jwt_secret_key,
        algorithm=active_settings.jwt_algorithm,
    )
