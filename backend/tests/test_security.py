"""Unit tests for password hashing and HS256 JWT access-token utilities."""

from datetime import UTC, datetime, timedelta

import pytest

from app.core.security import (
    TokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_password_hash_is_salted_and_verifies_correctly() -> None:
    first_hash = hash_password("SecurePass123!")
    second_hash = hash_password("SecurePass123!")

    assert first_hash != "SecurePass123!"
    assert "SecurePass123!" not in first_hash
    assert first_hash != second_hash
    assert verify_password("SecurePass123!", first_hash) is True
    assert verify_password("SecurePass123!", second_hash) is True
    assert verify_password("WrongPass123!", first_hash) is False


def test_verify_password_rejects_malformed_hashes() -> None:
    assert verify_password("SecurePass123!", "plaintext") is False
    assert verify_password("SecurePass123!", "bcrypt$1$2$3$abc$def") is False
    assert verify_password("SecurePass123!", "scrypt$0$8$1$abc$def") is False
    assert verify_password("SecurePass123!", "scrypt$16384$8$1$not-valid-b64!$def") is False


def test_access_token_round_trip() -> None:
    now = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)
    token, expires_in = create_access_token(
        user_id=42,
        role="Employer",
        secret_key="test-secret-key",
        expires_minutes=30,
        now=now,
    )

    assert expires_in == 1800
    payload = decode_access_token(token, secret_key="test-secret-key", now=now)
    assert payload.user_id == 42
    assert payload.role == "Employer"
    assert payload.expires_at - payload.issued_at == 1800


def test_access_token_rejects_expired_tampered_and_wrong_secret_tokens() -> None:
    issued = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)
    token, _ = create_access_token(
        user_id=7,
        role="Candidate",
        secret_key="test-secret-key",
        expires_minutes=15,
        now=issued,
    )

    with pytest.raises(TokenError, match="expired"):
        decode_access_token(
            token,
            secret_key="test-secret-key",
            now=issued + timedelta(minutes=15),
        )

    with pytest.raises(TokenError, match="signature"):
        decode_access_token(token, secret_key="different-secret-key", now=issued)

    header, payload, signature = token.split(".")
    tampered = f"{header}.{payload}x.{signature}"
    with pytest.raises(TokenError):
        decode_access_token(tampered, secret_key="test-secret-key", now=issued)

    with pytest.raises(TokenError):
        decode_access_token("not-a-jwt", secret_key="test-secret-key", now=issued)
