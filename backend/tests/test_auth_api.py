"""API tests for POST /api/auth/register, POST /api/auth/login, and GET /api/auth/me.

Accounts are served from memory (``user_store`` fixture); the PostgreSQL-backed repository
is covered by ``tests/integration/test_auth.py``.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.tokens import AccessTokenCodec
from app.domain.enums import UserRole
from tests.support import (
    DEFAULT_PASSWORD,
    TEST_JWT_SECRET,
    InMemoryUserStore,
    LogIn,
    RegisterUser,
)

VALID_REGISTRATION = {
    "email": "candidate@example.com",
    "password": DEFAULT_PASSWORD,
    "role": "Candidate",
}


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _registration(**changes: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {**VALID_REGISTRATION, **changes}
    return {key: value for key, value in payload.items() if value is not None}


def _assert_unauthenticated(response: Any) -> None:
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json() == {"detail": "Authentication required. Log in and try again."}


# --- Registration -------------------------------------------------------------------------


@pytest.mark.usefixtures("user_store")
@pytest.mark.parametrize("role", ["Candidate", "Employer"])
def test_register_creates_an_account_with_the_chosen_role(client: TestClient, role: str) -> None:
    response = client.post("/api/auth/register", json=_registration(role=role))

    assert response.status_code == 201
    assert response.json() == {"id": 1, "email": "candidate@example.com", "role": role}


def test_register_stores_only_a_password_hash(
    client: TestClient, user_store: InMemoryUserStore
) -> None:
    response = client.post("/api/auth/register", json=VALID_REGISTRATION)

    assert response.status_code == 201
    [user] = user_store.users
    assert user.password_hash.startswith("$argon2id$")
    assert DEFAULT_PASSWORD not in user.password_hash
    assert DEFAULT_PASSWORD not in response.text
    assert "password" not in response.text


def test_register_ignores_surrounding_whitespace_and_keeps_letter_case(
    client: TestClient, user_store: InMemoryUserStore
) -> None:
    response = client.post(
        "/api/auth/register", json=_registration(email="  Ada.Lovelace@Example.com ")
    )

    assert response.status_code == 201
    assert response.json()["email"] == "Ada.Lovelace@Example.com"


@pytest.mark.usefixtures("user_store")
def test_register_rejects_a_duplicate_email_ignoring_case(client: TestClient) -> None:
    assert client.post("/api/auth/register", json=VALID_REGISTRATION).status_code == 201

    response = client.post(
        "/api/auth/register",
        json=_registration(email="CANDIDATE@Example.COM", role="Employer"),
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "An account with this email address already exists."}


@pytest.mark.usefixtures("user_store")
@pytest.mark.parametrize(
    "password",
    ["12345678", "        ", "pässwörd", "🔑🔑🔑🔑🔑🔑🔑🔑", "x" * 128],
    ids=["eight-digits", "eight-spaces", "non-ascii", "eight-emoji", "maximum-length"],
)
def test_register_accepts_passwords_of_at_least_eight_characters(
    client: TestClient, password: str
) -> None:
    response = client.post("/api/auth/register", json=_registration(password=password))

    assert response.status_code == 201


@pytest.mark.usefixtures("user_store")
@pytest.mark.parametrize(
    ("payload", "invalid_field"),
    [
        (_registration(email=None), "email"),
        (_registration(email=""), "email"),
        (_registration(email="   "), "email"),
        (_registration(email="not-an-email"), "email"),
        (_registration(email="name@localhost"), "email"),
        (_registration(email="name@example."), "email"),
        (_registration(email="first last@example.com"), "email"),
        (_registration(email="@example.com"), "email"),
        (_registration(email="name@@example.com"), "email"),
        (_registration(email=f"{'a' * 65}@example.com"), "email"),
        (_registration(email=f"name@{'a' * 250}.com"), "email"),
        (_registration(email=12345), "email"),
        (_registration(password=None), "password"),
        (_registration(password="1234567"), "password"),
        (_registration(password="🔑" * 7), "password"),
        (_registration(password="x" * 129), "password"),
        (_registration(role=None), "role"),
        (_registration(role="Admin"), "role"),
        (_registration(role="candidate"), "role"),
        (_registration(role=""), "role"),
    ],
)
def test_register_rejects_invalid_input_with_422(
    client: TestClient, payload: dict[str, Any], invalid_field: str
) -> None:
    response = client.post("/api/auth/register", json=payload)

    assert response.status_code == 422
    errors = response.json()["detail"]
    assert [error["loc"] for error in errors] == [["body", invalid_field]]
    assert all(set(error) == {"loc", "msg", "type"} for error in errors)


@pytest.mark.usefixtures("user_store")
def test_validation_errors_never_echo_the_submitted_password(client: TestClient) -> None:
    response = client.post("/api/auth/register", json=_registration(password="short!!"))

    assert response.status_code == 422
    assert "short!!" not in response.text


@pytest.mark.usefixtures("user_store")
@pytest.mark.parametrize(
    ("content", "content_type"),
    [("{not json", "application/json"), ("[]", "application/json"), ("", "application/json")],
)
def test_register_rejects_malformed_bodies_with_422(
    client: TestClient, content: str, content_type: str
) -> None:
    response = client.post(
        "/api/auth/register", content=content, headers={"Content-Type": content_type}
    )

    assert response.status_code == 422


# --- Login ----------------------------------------------------------------------------------


@pytest.mark.usefixtures("user_store")
def test_login_returns_a_bearer_access_token(
    client: TestClient, register_user: RegisterUser
) -> None:
    register_user("candidate@example.com")

    response = client.post(
        "/api/auth/login",
        json={"email": "candidate@example.com", "password": DEFAULT_PASSWORD},
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"access_token", "token_type", "expires_in"}
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 60 * 60
    assert body["access_token"].count(".") == 2
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.usefixtures("user_store")
def test_login_matches_the_email_ignoring_case_and_whitespace(
    client: TestClient, register_user: RegisterUser
) -> None:
    register_user("Candidate@Example.com")

    response = client.post(
        "/api/auth/login",
        json={"email": " CANDIDATE@example.COM ", "password": DEFAULT_PASSWORD},
    )

    assert response.status_code == 200


@pytest.mark.usefixtures("user_store")
@pytest.mark.parametrize(
    ("email", "password"),
    [
        ("candidate@example.com", "wrong password"),
        ("candidate@example.com", DEFAULT_PASSWORD.upper()),
        ("nobody@example.com", DEFAULT_PASSWORD),
        ("not-an-email", DEFAULT_PASSWORD),
    ],
    ids=["wrong-password", "password-case", "unknown-email", "malformed-email"],
)
def test_login_rejects_incorrect_credentials_with_one_generic_message(
    client: TestClient, register_user: RegisterUser, email: str, password: str
) -> None:
    register_user("candidate@example.com")

    response = client.post("/api/auth/login", json={"email": email, "password": password})

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json() == {"detail": "Incorrect email address or password."}


@pytest.mark.usefixtures("user_store")
@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"email": "candidate@example.com"},
        {"password": DEFAULT_PASSWORD},
        {"email": "", "password": DEFAULT_PASSWORD},
        {"email": "candidate@example.com", "password": ""},
        {"email": ["candidate@example.com"], "password": DEFAULT_PASSWORD},
    ],
)
def test_login_rejects_invalid_input_with_422(client: TestClient, payload: dict[str, Any]) -> None:
    response = client.post("/api/auth/login", json=payload)

    assert response.status_code == 422


# --- Current user ---------------------------------------------------------------------------


@pytest.mark.usefixtures("user_store")
def test_me_returns_the_authenticated_user(
    client: TestClient, register_user: RegisterUser, log_in: LogIn
) -> None:
    employer = register_user("employer@example.com", role=UserRole.EMPLOYER)
    token = log_in("employer@example.com")

    response = client.get("/api/auth/me", headers=_bearer(token))

    assert response.status_code == 200
    assert response.json() == {
        "id": employer["id"],
        "email": "employer@example.com",
        "role": "Employer",
    }
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.usefixtures("user_store")
def test_each_token_identifies_its_own_user(
    client: TestClient, register_user: RegisterUser, log_in: LogIn
) -> None:
    register_user("candidate@example.com", role=UserRole.CANDIDATE)
    register_user("employer@example.com", role=UserRole.EMPLOYER)

    candidate = client.get("/api/auth/me", headers=_bearer(log_in("candidate@example.com")))
    employer = client.get("/api/auth/me", headers=_bearer(log_in("employer@example.com")))

    assert candidate.json()["email"] == "candidate@example.com"
    assert employer.json()["email"] == "employer@example.com"


@pytest.mark.usefixtures("user_store")
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": ""},
        {"Authorization": "Bearer"},
        {"Authorization": "Bearer not-a-token"},
        {"Authorization": "Basic Y2FuZGlkYXRlOnBhc3N3b3Jk"},
        {"Authorization": "Token abc.def.ghi"},
    ],
    ids=["missing", "empty", "no-token", "garbage", "basic-scheme", "unknown-scheme"],
)
def test_me_requires_a_valid_bearer_token(client: TestClient, headers: dict[str, str]) -> None:
    _assert_unauthenticated(client.get("/api/auth/me", headers=headers))


@pytest.mark.usefixtures("user_store")
def test_me_accepts_the_scheme_name_in_any_case(
    client: TestClient, register_user: RegisterUser, log_in: LogIn
) -> None:
    register_user("candidate@example.com")
    token = log_in("candidate@example.com")

    response = client.get("/api/auth/me", headers={"Authorization": f"bearer {token}"})

    assert response.status_code == 200


@pytest.mark.usefixtures("user_store")
def test_me_rejects_an_expired_token(client: TestClient, register_user: RegisterUser) -> None:
    user = register_user("candidate@example.com")
    issued_at = datetime.now(UTC) - timedelta(minutes=61)
    codec = AccessTokenCodec(TEST_JWT_SECRET, timedelta(minutes=60), clock=lambda: issued_at)
    expired_token = codec.issue(int(str(user["id"]))).token

    _assert_unauthenticated(client.get("/api/auth/me", headers=_bearer(expired_token)))


@pytest.mark.usefixtures("user_store")
def test_me_rejects_a_token_signed_with_another_secret(
    client: TestClient, register_user: RegisterUser
) -> None:
    user = register_user("candidate@example.com")
    forged = AccessTokenCodec("an-attacker-chosen-secret-of-32-chars!", timedelta(minutes=60))

    response = client.get("/api/auth/me", headers=_bearer(forged.issue(int(str(user["id"]))).token))

    _assert_unauthenticated(response)


def test_me_rejects_a_token_whose_account_no_longer_exists(
    client: TestClient,
    user_store: InMemoryUserStore,
    register_user: RegisterUser,
    log_in: LogIn,
) -> None:
    user = register_user("candidate@example.com")
    token = log_in("candidate@example.com")
    user_store.remove(int(str(user["id"])))

    _assert_unauthenticated(client.get("/api/auth/me", headers=_bearer(token)))


@pytest.mark.usefixtures("user_store")
def test_tokens_stay_valid_until_expiry_because_logout_is_client_side(
    client: TestClient, register_user: RegisterUser, log_in: LogIn
) -> None:
    """SRS: logout only discards the token in the frontend; there is no revocation."""
    register_user("candidate@example.com")
    first_token = log_in("candidate@example.com")
    log_in("candidate@example.com")  # a later session does not invalidate earlier tokens

    response = client.get("/api/auth/me", headers=_bearer(first_token))

    assert response.status_code == 200


@pytest.mark.usefixtures("user_store")
def test_there_is_no_logout_endpoint(client: TestClient) -> None:
    assert client.post("/api/auth/logout").status_code == 404


# --- Failure handling and documentation -----------------------------------------------------


def test_auth_endpoints_answer_503_without_details_when_postgres_is_unreachable(
    client: TestClient,
) -> None:
    response = client.post("/api/auth/register", json=VALID_REGISTRATION)

    assert response.status_code == 503
    assert response.json() == {
        "detail": "The service is temporarily unavailable. Please try again shortly."
    }
    for sensitive in ("not-a-real-secret", "127.0.0.1", "psycopg", "OperationalError"):
        assert sensitive not in response.text


def test_unexpected_errors_return_a_generic_json_500(app: FastAPI) -> None:
    @app.get("/api/test/crash")
    def crash() -> None:
        raise RuntimeError("internal detail that must not leak")

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/test/crash")

    assert response.status_code == 500
    assert response.json() == {"detail": "An unexpected error occurred."}


def test_auth_endpoints_are_documented_with_bearer_security(client: TestClient) -> None:
    schema = client.get("/api/openapi.json").json()
    paths = schema["paths"]

    assert set(paths["/api/auth/register"]["post"]["responses"]) >= {"201", "409", "422"}
    assert set(paths["/api/auth/login"]["post"]["responses"]) >= {"200", "401", "422"}
    assert set(paths["/api/auth/me"]["get"]["responses"]) >= {"200", "401"}
    assert paths["/api/auth/me"]["get"]["security"] == [{"HTTPBearer": []}]
    assert schema["components"]["securitySchemes"]["HTTPBearer"]["scheme"] == "bearer"
