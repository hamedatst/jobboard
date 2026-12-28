"""Unit tests of access-token issuing and verification (identity.tokens)."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest

from identity.domain import InvalidAccessTokenError
from identity.tokens import ALGORITHM, ISSUER, AccessTokenService
from shared.config import AccessTokenSettings
from tests.support import TEST_ACCESS_TOKEN_SECRET

NOW = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)


def service(expire_minutes: int = 60, at: datetime = NOW) -> AccessTokenService:
    settings = AccessTokenSettings(
        access_token_secret=TEST_ACCESS_TOKEN_SECRET,
        access_token_expire_minutes=expire_minutes,
    )
    return AccessTokenService(settings, clock=lambda: at)


def encode(claims: dict[str, object]) -> str:
    return jwt.encode(claims, TEST_ACCESS_TOKEN_SECRET, algorithm=ALGORITHM)


def test_issued_token_identifies_the_user() -> None:
    current = datetime.now(UTC)
    tokens = service(at=current)

    assert tokens.verify(tokens.issue(user_id=7).value) == 7


def test_token_lifetime_follows_the_configuration() -> None:
    issued = service(expire_minutes=15).issue(user_id=7)

    claims = jwt.decode(
        issued.value,
        TEST_ACCESS_TOKEN_SECRET,
        algorithms=[ALGORITHM],
        options={"verify_exp": False},
    )
    assert issued.expires_in == 15 * 60
    assert claims["exp"] - claims["iat"] == 15 * 60
    assert (claims["sub"], claims["iss"]) == ("7", ISSUER)


def test_token_is_rejected_after_it_expires() -> None:
    expired = service(expire_minutes=60, at=datetime.now(UTC) - timedelta(minutes=61)).issue(7)

    with pytest.raises(InvalidAccessTokenError):
        service().verify(expired.value)


@pytest.mark.parametrize("missing", ["exp", "iat", "iss", "sub"])
def test_token_without_a_required_claim_is_rejected(missing: str) -> None:
    now = datetime.now(UTC)
    claims: dict[str, object] = {
        "sub": "7",
        "iat": now,
        "exp": now + timedelta(hours=1),
        "iss": ISSUER,
    }
    del claims[missing]

    with pytest.raises(InvalidAccessTokenError):
        service().verify(encode(claims))


@pytest.mark.parametrize("subject", ["abc", "-1", "1.5", ""])
def test_token_with_a_non_numeric_subject_is_rejected(subject: str) -> None:
    now = datetime.now(UTC)
    token = encode({"sub": subject, "iat": now, "exp": now + timedelta(hours=1), "iss": ISSUER})

    with pytest.raises(InvalidAccessTokenError):
        service().verify(token)


# Signing with the HS256 key under HS512 is deliberate (algorithm-confusion check).
@pytest.mark.filterwarnings("ignore::jwt.warnings.InsecureKeyLengthWarning")
def test_token_signed_with_a_different_algorithm_is_rejected() -> None:
    now = datetime.now(UTC)
    claims = {"sub": "7", "iat": now, "exp": now + timedelta(hours=1), "iss": ISSUER}
    token = jwt.encode(claims, TEST_ACCESS_TOKEN_SECRET, algorithm="HS512")

    with pytest.raises(InvalidAccessTokenError):
        service().verify(token)
