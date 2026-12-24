from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.domain import Role
from app.security.tokens import (
    AccessTokenIssuer,
    AccessTokenVerifier,
    InvalidAccessTokenError,
    Principal,
)

ISSUER = "jobboard-identity"
AUDIENCE = "jobboard-api"
NOW = datetime(2026, 5, 4, 12, 30, 15, 987654, tzinfo=UTC)
KEY = Ed25519PrivateKey.generate()


def make_issuer(clock: datetime = NOW, ttl: timedelta = timedelta(minutes=60)) -> AccessTokenIssuer:
    return AccessTokenIssuer(KEY, issuer=ISSUER, audience=AUDIENCE, ttl=ttl, clock=lambda: clock)


def verifier() -> AccessTokenVerifier:
    return AccessTokenVerifier(KEY.public_key(), issuer=ISSUER, audience=AUDIENCE)


def now_claims(**overrides: Any) -> dict[str, Any]:
    issued_at = datetime.now(UTC)
    claims: dict[str, Any] = {
        "sub": "7",
        "role": "Candidate",
        "iat": issued_at,
        "exp": issued_at + timedelta(minutes=5),
        "iss": ISSUER,
        "aud": AUDIENCE,
    }
    return {key: value for key, value in (claims | overrides).items() if value is not None}


def test_issued_token_contains_documented_claims() -> None:
    token = make_issuer().issue(42, Role.EMPLOYER)

    claims = jwt.decode(token.value, options={"verify_signature": False})
    header = jwt.get_unverified_header(token.value)

    assert header["alg"] == "EdDSA"
    assert claims == {
        "sub": "42",
        "role": "Employer",
        "iat": int(NOW.replace(microsecond=0).timestamp()),
        "exp": int(NOW.replace(microsecond=0).timestamp()) + 3600,
        "iss": ISSUER,
        "aud": AUDIENCE,
    }
    assert token.expires_in == 3600
    assert token.expires_at == NOW.replace(microsecond=0) + timedelta(hours=1)


def test_verifier_accepts_fresh_token() -> None:
    token = make_issuer(clock=datetime.now(UTC)).issue(42, Role.CANDIDATE)

    assert verifier().verify(token.value) == Principal(user_id=42, role=Role.CANDIDATE)


def test_verifier_rejects_expired_token_beyond_leeway() -> None:
    issued = datetime.now(UTC) - timedelta(minutes=5, seconds=30)
    token = make_issuer(clock=issued, ttl=timedelta(minutes=5)).issue(1, Role.CANDIDATE)

    with pytest.raises(InvalidAccessTokenError):
        verifier().verify(token.value)


def test_verifier_tolerates_small_clock_skew() -> None:
    issued = datetime.now(UTC) - timedelta(minutes=5) + timedelta(seconds=-3)
    token = make_issuer(clock=issued, ttl=timedelta(minutes=5)).issue(1, Role.CANDIDATE)

    assert verifier().verify(token.value).user_id == 1


def test_verifier_rejects_token_signed_with_another_key() -> None:
    forged = jwt.encode(now_claims(), Ed25519PrivateKey.generate(), algorithm="EdDSA")

    with pytest.raises(InvalidAccessTokenError):
        verifier().verify(forged)


def test_verifier_rejects_tampered_payload() -> None:
    token = make_issuer(clock=datetime.now(UTC)).issue(1, Role.CANDIDATE).value
    header, _, signature = token.split(".")
    forged_claims = now_claims(sub="1", role="Employer")
    other_payload = jwt.encode(forged_claims, KEY, algorithm="EdDSA").split(".")[1]

    with pytest.raises(InvalidAccessTokenError):
        verifier().verify(f"{header}.{other_payload}.{signature}")


def test_verifier_rejects_unsigned_and_symmetric_tokens() -> None:
    unsigned = jwt.encode(now_claims(), key="", algorithm="none")
    public_bytes = KEY.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw
    )
    # Algorithm confusion: an HMAC token keyed with the (public) verification key.
    symmetric = jwt.encode(now_claims(), public_bytes, algorithm="HS256")

    for token in (unsigned, symmetric):
        with pytest.raises(InvalidAccessTokenError):
            verifier().verify(token)


@pytest.mark.parametrize(
    "overrides",
    [
        {"iss": "someone-else"},
        {"aud": "another-api"},
        {"sub": None},
        {"role": None},
        {"exp": None},
        {"iat": None},
        {"iss": None},
        {"aud": None},
        {"sub": "abc"},
        {"sub": "0"},
        {"sub": "-3"},
        {"sub": 7},
        {"role": "Admin"},
        {"role": "candidate"},
    ],
)
def test_verifier_rejects_invalid_claims(overrides: dict[str, Any]) -> None:
    token = jwt.encode(now_claims(**overrides), KEY, algorithm="EdDSA")

    with pytest.raises(InvalidAccessTokenError):
        verifier().verify(token)


@pytest.mark.parametrize("token", ["", "abc", "a.b.c", "Bearer x.y.z"])
def test_verifier_rejects_malformed_tokens(token: str) -> None:
    with pytest.raises(InvalidAccessTokenError):
        verifier().verify(token)
