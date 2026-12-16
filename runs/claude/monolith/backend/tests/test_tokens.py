"""Tests for access token issuing and verification."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.tokens import AccessTokenCodec, InvalidAccessTokenError
from tests.support import TEST_JWT_SECRET

LIFETIME = timedelta(minutes=60)


def _codec(issued_at: datetime | None = None) -> AccessTokenCodec:
    if issued_at is None:
        return AccessTokenCodec(TEST_JWT_SECRET, LIFETIME)
    return AccessTokenCodec(TEST_JWT_SECRET, LIFETIME, clock=lambda: issued_at)


def _claims(**overrides: object) -> dict[str, object]:
    now = datetime.now(UTC)
    claims: dict[str, object] = {"sub": "7", "iat": now, "exp": now + LIFETIME}
    claims.update(overrides)
    return {key: value for key, value in claims.items() if value is not None}


def test_issued_token_identifies_the_user() -> None:
    codec = _codec()

    issued = codec.issue(42)

    assert codec.read_user_id(issued.token) == 42
    assert issued.expires_in_seconds == 3600


def test_token_contains_only_identity_and_timing_claims() -> None:
    issued_at = datetime(2026, 1, 1, 12, 0, tzinfo=UTC)
    token = _codec(issued_at).issue(42).token

    claims = jwt.decode(token, options={"verify_signature": False})

    assert claims == {
        "sub": "42",
        "iat": int(issued_at.timestamp()),
        "exp": int((issued_at + LIFETIME).timestamp()),
    }
    assert jwt.get_unverified_header(token)["alg"] == "HS256"


def test_expired_token_is_rejected() -> None:
    token = _codec(datetime.now(UTC) - LIFETIME - timedelta(seconds=1)).issue(42).token

    with pytest.raises(InvalidAccessTokenError):
        _codec().read_user_id(token)


def test_token_signed_with_another_secret_is_rejected() -> None:
    token = AccessTokenCodec("another-secret-that-is-long-enough-123", LIFETIME).issue(42).token

    with pytest.raises(InvalidAccessTokenError):
        _codec().read_user_id(token)


def test_tampered_payload_is_rejected() -> None:
    header, _payload, signature = _codec().issue(42).token.split(".")
    forged_payload = jwt.encode(_claims(sub="1"), TEST_JWT_SECRET).split(".")[1]

    with pytest.raises(InvalidAccessTokenError):
        _codec().read_user_id(f"{header}.{forged_payload}.{signature}")


@pytest.mark.parametrize(
    "token",
    [
        "",
        "not-a-token",
        "a.b.c",
        jwt.encode(_claims(), key=None, algorithm="none"),
        jwt.encode(_claims(), TEST_JWT_SECRET, algorithm="HS512"),
    ],
    ids=["empty", "garbage", "malformed", "unsigned", "other-algorithm"],
)
def test_malformed_or_unsigned_tokens_are_rejected(token: str) -> None:
    with pytest.raises(InvalidAccessTokenError):
        _codec().read_user_id(token)


@pytest.mark.parametrize(
    "claims",
    [
        _claims(exp=None),
        _claims(iat=None),
        _claims(sub=None),
        _claims(sub="not-a-number"),
        _claims(sub="-1"),
        _claims(sub="٣"),
    ],
    ids=["no-exp", "no-iat", "no-sub", "non-numeric-sub", "negative-sub", "non-ascii-digit"],
)
def test_tokens_without_valid_required_claims_are_rejected(claims: dict[str, object]) -> None:
    token = jwt.encode(claims, TEST_JWT_SECRET, algorithm="HS256")

    with pytest.raises(InvalidAccessTokenError):
        _codec().read_user_id(token)
