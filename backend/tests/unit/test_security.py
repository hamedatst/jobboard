"""Unit tests for password hashing and JWT access-token utilities."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.security import (
    JWT_ALGORITHM,
    InvalidAccessTokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.db.models import UserRole

SECRET = "unit-test-jwt-secret-at-least-32-chars"


def test_password_hash_uses_argon2_and_verifies_match_only() -> None:
    hashed = hash_password("SecurePass123!")
    assert hashed != "SecurePass123!"
    assert hashed.startswith("$argon2")
    assert verify_password("SecurePass123!", hashed) is True
    assert verify_password("WrongPass123!", hashed) is False


def test_create_and_decode_access_token_roundtrip() -> None:
    token, expires_in = create_access_token(
        user_id=42,
        role=UserRole.EMPLOYER,
        secret_key=SECRET,
        expires_minutes=30,
    )
    assert expires_in == 1800

    claims = decode_access_token(token, SECRET)
    assert claims.user_id == 42
    assert claims.role == UserRole.EMPLOYER
    assert claims.expires_at > datetime.now(UTC)


def test_decode_access_token_rejects_expired_token() -> None:
    now = datetime.now(UTC)
    expired_token = jwt.encode(
        {
            "sub": "1",
            "role": "Candidate",
            "iat": now - timedelta(minutes=10),
            "exp": now - timedelta(minutes=1),
        },
        SECRET,
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(expired_token, SECRET)


def test_decode_access_token_rejects_invalid_signature_and_claims() -> None:
    token, _ = create_access_token(
        user_id=7,
        role=UserRole.CANDIDATE,
        secret_key=SECRET,
        expires_minutes=15,
    )
    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token, "completely-different-secret-key-here")

    bad_role_token = jwt.encode(
        {
            "sub": "7",
            "role": "Admin",
            "iat": datetime.now(UTC),
            "exp": datetime.now(UTC) + timedelta(minutes=15),
        },
        SECRET,
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(bad_role_token, SECRET)

    missing_sub_token = jwt.encode(
        {
            "role": "Candidate",
            "iat": datetime.now(UTC),
            "exp": datetime.now(UTC) + timedelta(minutes=15),
        },
        SECRET,
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(missing_sub_token, SECRET)
