"""Login, current user and access tokens (SRS: Authentication and authorization)."""

import base64
import json
import sqlite3
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine
from sqlalchemy.pool import NullPool

from identity.tokens import AccessTokenService
from shared.config import AccessTokenSettings, get_access_token_settings
from shared.database import get_engine
from tests.support import DEFAULT_PASSWORD, TEST_ACCESS_TOKEN_SECRET, Accounts

LOGIN_URL = "/api/auth/login"
ME_URL = "/api/auth/me"
INVALID_CREDENTIALS = {"detail": "Incorrect email address or password."}


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# --- Login -----------------------------------------------------------------


def test_login_with_valid_credentials_returns_a_bearer_token(
    client: TestClient, accounts: Accounts
) -> None:
    accounts.register("candidate@example.com")

    response = client.post(
        LOGIN_URL, json={"email": "candidate@example.com", "password": DEFAULT_PASSWORD}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 3600
    assert isinstance(body["access_token"], str)
    assert body["access_token"]


def test_login_ignores_email_letter_case_and_surrounding_spaces(
    client: TestClient, accounts: Accounts
) -> None:
    accounts.register("Jane.Doe@Example.com")

    response = client.post(
        LOGIN_URL, json={"email": " jane.doe@EXAMPLE.com ", "password": DEFAULT_PASSWORD}
    )

    assert response.status_code == 200


@pytest.mark.parametrize(
    ("email", "password"),
    [
        ("candidate@example.com", "wrong-password"),
        ("candidate@example.com", DEFAULT_PASSWORD.upper()),
        ("unknown@example.com", DEFAULT_PASSWORD),
    ],
)
def test_login_with_invalid_credentials_is_rejected_without_revealing_which_part(
    client: TestClient, accounts: Accounts, email: str, password: str
) -> None:
    accounts.register("candidate@example.com")

    response = client.post(LOGIN_URL, json={"email": email, "password": password})

    assert response.status_code == 401
    assert response.json() == INVALID_CREDENTIALS
    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"email": "candidate@example.com"},
        {"password": DEFAULT_PASSWORD},
        {"email": "", "password": DEFAULT_PASSWORD},
        {"email": "candidate@example.com", "password": ""},
        {"email": 42, "password": DEFAULT_PASSWORD},
    ],
)
def test_login_with_missing_or_malformed_fields_is_rejected(
    client: TestClient, body: dict[str, object]
) -> None:
    response = client.post(LOGIN_URL, json=body)

    assert response.status_code == 422


# --- Current user ------------------------------------------------------------


@pytest.mark.parametrize("role", ["Candidate", "Employer"])
def test_current_user_is_returned_for_a_valid_token(
    client: TestClient, accounts: Accounts, role: str
) -> None:
    registered = accounts.register("user@example.com", role=role)
    token = accounts.login("user@example.com")

    response = client.get(ME_URL, headers=bearer(token))

    assert response.status_code == 200
    assert response.json() == registered


def test_current_user_requires_authentication(client: TestClient) -> None:
    response = client.get(ME_URL)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json() == {"detail": "Authentication is required. Please log in."}


@pytest.mark.parametrize(
    "authorization",
    ["Bearer", "Bearer ", "Basic dXNlcjpwYXNzd29yZA==", "Token abc", "Bearer not-a-jwt"],
)
def test_malformed_authorization_header_is_rejected(client: TestClient, authorization: str) -> None:
    response = client.get(ME_URL, headers={"Authorization": authorization})

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_expired_token_is_rejected(client: TestClient, accounts: Accounts) -> None:
    user = accounts.register("candidate@example.com")
    two_hours_ago = datetime.now(UTC) - timedelta(hours=2)
    tokens = AccessTokenService(get_access_token_settings(), clock=lambda: two_hours_ago)

    response = client.get(ME_URL, headers=bearer(tokens.issue(user["id"]).value))

    assert response.status_code == 401
    assert response.json() == {
        "detail": "Your session is invalid or has expired. Please log in again."
    }


def test_token_signed_with_another_key_is_rejected(client: TestClient, accounts: Accounts) -> None:
    user = accounts.register("candidate@example.com")
    foreign = AccessTokenService(
        AccessTokenSettings(access_token_secret="another-secret-key-0123456789abcdef")
    )

    response = client.get(ME_URL, headers=bearer(foreign.issue(user["id"]).value))

    assert response.status_code == 401


def test_unsigned_token_is_rejected(client: TestClient, accounts: Accounts) -> None:
    user = accounts.register("candidate@example.com")
    now = datetime.now(UTC)
    claims = {
        "sub": str(user["id"]),
        "iat": now,
        "exp": now + timedelta(hours=1),
        "iss": "jobboard",
    }
    unsigned = jwt.encode(claims, key=None, algorithm="none")

    response = client.get(ME_URL, headers=bearer(unsigned))

    assert response.status_code == 401


def test_token_with_tampered_subject_is_rejected(client: TestClient, accounts: Accounts) -> None:
    accounts.register("victim@example.com", role="Employer")
    accounts.register("attacker@example.com")
    header, payload, signature = accounts.login("attacker@example.com").split(".")
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    claims["sub"] = "1"
    forged_payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode()

    response = client.get(ME_URL, headers=bearer(f"{header}.{forged_payload}.{signature}"))

    assert response.status_code == 401


def test_token_with_wrong_issuer_is_rejected(client: TestClient, accounts: Accounts) -> None:
    user = accounts.register("candidate@example.com")
    now = datetime.now(UTC)
    claims = {"sub": str(user["id"]), "iat": now, "exp": now + timedelta(hours=1), "iss": "other"}
    token = jwt.encode(claims, TEST_ACCESS_TOKEN_SECRET, algorithm="HS256")

    response = client.get(ME_URL, headers=bearer(token))

    assert response.status_code == 401


def test_token_of_an_unknown_user_is_rejected(client: TestClient) -> None:
    token = AccessTokenService(get_access_token_settings()).issue(user_id=999).value

    response = client.get(ME_URL, headers=bearer(token))

    assert response.status_code == 401


# --- Logout ------------------------------------------------------------------


def test_logout_is_client_side_and_issued_tokens_stay_valid_until_expiry(
    client: TestClient, accounts: Accounts
) -> None:
    """SRS: logout has no backend endpoint; the frontend discards the token."""
    accounts.register("candidate@example.com")
    token = accounts.login("candidate@example.com")

    assert client.post("/api/auth/logout", headers=bearer(token)).status_code in {404, 405}
    assert client.get(ME_URL, headers=bearer(token)).status_code == 200


# --- Database outage ---------------------------------------------------------


def test_requests_fail_with_503_while_the_database_is_unavailable_and_then_recover(
    app: FastAPI, client: TestClient, accounts: Accounts, engine: Engine
) -> None:
    accounts.register("candidate@example.com")
    credentials = {"email": "candidate@example.com", "password": DEFAULT_PASSWORD}

    def refuse_connection() -> sqlite3.Connection:
        raise sqlite3.OperationalError("connection refused by db:5432")

    unavailable = create_engine("sqlite://", creator=refuse_connection, poolclass=NullPool)
    app.dependency_overrides[get_engine] = lambda: unavailable
    during_outage = client.post(LOGIN_URL, json=credentials)

    app.dependency_overrides[get_engine] = lambda: engine
    after_recovery = client.post(LOGIN_URL, json=credentials)

    assert during_outage.status_code == 503
    assert "db:5432" not in during_outage.text
    assert "OperationalError" not in during_outage.text
    assert after_recovery.status_code == 200
