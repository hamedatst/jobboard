"""Unit tests for the authentication use cases, using in-memory test doubles."""

from datetime import UTC, datetime, timedelta

import pytest

from app.core.tokens import AccessTokenCodec
from app.domain.enums import UserRole
from app.domain.errors import (
    AuthenticationRequiredError,
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
)
from app.services.auth_service import AuthService
from tests.support import (
    TEST_JWT_SECRET,
    InMemoryUserStore,
    RecordingTransaction,
    fast_password_hasher,
)

PASSWORD = "a-good-password"
LIFETIME = timedelta(minutes=60)


class Harness:
    def __init__(self) -> None:
        self.users = InMemoryUserStore()
        self.transaction = RecordingTransaction()
        self.passwords = fast_password_hasher()
        self.tokens = AccessTokenCodec(TEST_JWT_SECRET, LIFETIME)
        self.service = AuthService(self.users, self.transaction, self.passwords, self.tokens)


@pytest.fixture
def harness() -> Harness:
    return Harness()


def test_register_stores_a_password_hash_and_commits(harness: Harness) -> None:
    user = harness.service.register(
        email="Ada@Example.com", password=PASSWORD, role=UserRole.EMPLOYER
    )

    assert user.email == "Ada@Example.com"
    assert user.role is UserRole.EMPLOYER
    assert user.password_hash != PASSWORD
    assert harness.passwords.verify(user.password_hash, PASSWORD)
    assert harness.transaction.commits == 1


def test_register_rejects_an_email_that_differs_only_in_case(harness: Harness) -> None:
    harness.service.register(email="ada@example.com", password=PASSWORD, role=UserRole.CANDIDATE)

    with pytest.raises(EmailAlreadyRegisteredError):
        harness.service.register(email="ADA@example.COM", password=PASSWORD, role=UserRole.EMPLOYER)
    assert len(harness.users.users) == 1
    assert harness.transaction.commits == 1


def test_register_reports_a_concurrent_duplicate_without_committing(harness: Harness) -> None:
    class RacingStore(InMemoryUserStore):
        """The lookup misses an account that a concurrent request inserts first."""

        def get_by_email(self, email: str) -> None:
            return None

    racing_store = RacingStore()
    racing_store.add(email="ada@example.com", password_hash="hash", role=UserRole.CANDIDATE)
    service = AuthService(racing_store, harness.transaction, harness.passwords, harness.tokens)

    with pytest.raises(EmailAlreadyRegisteredError):
        service.register(email="ada@example.com", password=PASSWORD, role=UserRole.CANDIDATE)
    assert harness.transaction.commits == 0


def test_log_in_issues_a_token_for_the_account(harness: Harness) -> None:
    user = harness.service.register(
        email="ada@example.com", password=PASSWORD, role=UserRole.CANDIDATE
    )

    issued = harness.service.log_in(email="ADA@EXAMPLE.COM", password=PASSWORD)

    assert issued.expires_in_seconds == 3600
    assert harness.service.authenticate(issued.token) is user


def test_log_in_rejects_a_wrong_password(harness: Harness) -> None:
    harness.service.register(email="ada@example.com", password=PASSWORD, role=UserRole.CANDIDATE)

    with pytest.raises(InvalidCredentialsError):
        harness.service.log_in(email="ada@example.com", password=PASSWORD + "!")


def test_log_in_rejects_an_unknown_email_after_equivalent_work(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    verifications: list[str] = []
    monkeypatch.setattr(harness.passwords, "spend_verification_time", verifications.append)

    with pytest.raises(InvalidCredentialsError):
        harness.service.log_in(email="nobody@example.com", password=PASSWORD)
    assert verifications == [PASSWORD]


@pytest.mark.parametrize("token", ["", "garbage", "a.b.c"])
def test_authenticate_rejects_invalid_tokens(harness: Harness, token: str) -> None:
    with pytest.raises(AuthenticationRequiredError):
        harness.service.authenticate(token)


def test_authenticate_rejects_expired_tokens(harness: Harness) -> None:
    user = harness.service.register(
        email="ada@example.com", password=PASSWORD, role=UserRole.CANDIDATE
    )
    issued_long_ago = datetime.now(UTC) - LIFETIME - timedelta(minutes=1)
    expired = AccessTokenCodec(TEST_JWT_SECRET, LIFETIME, clock=lambda: issued_long_ago)

    with pytest.raises(AuthenticationRequiredError):
        harness.service.authenticate(expired.issue(user.id).token)


def test_authenticate_rejects_tokens_of_accounts_that_no_longer_exist(harness: Harness) -> None:
    user = harness.service.register(
        email="ada@example.com", password=PASSWORD, role=UserRole.CANDIDATE
    )
    token = harness.service.log_in(email="ada@example.com", password=PASSWORD).token
    harness.users.remove(user.id)

    with pytest.raises(AuthenticationRequiredError):
        harness.service.authenticate(token)
