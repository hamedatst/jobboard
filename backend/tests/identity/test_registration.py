"""Registration: POST /api/auth/register (SRS: Registration)."""

from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, text

from identity.models import UserRecord
from tests.support import DEFAULT_PASSWORD, Accounts

REGISTER_URL = "/api/auth/register"


def registration(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "email": "candidate@example.com",
        "password": DEFAULT_PASSWORD,
        "role": "Candidate",
    }
    body.update(overrides)
    return body


def user_count(engine: Engine) -> int:
    with engine.connect() as connection:
        return connection.scalar(select(func.count()).select_from(UserRecord)) or 0


@pytest.mark.parametrize("role", ["Candidate", "Employer"])
def test_registration_creates_an_account_with_the_selected_role(
    client: TestClient, role: str
) -> None:
    email = f"{role.lower()}@example.com"

    response = client.post(REGISTER_URL, json=registration(email=email, role=role))

    assert response.status_code == 201
    body = response.json()
    assert set(body) == {"id", "email", "role", "created_at"}
    assert isinstance(body["id"], int)
    assert (body["email"], body["role"]) == (email, role)
    assert datetime.fromisoformat(body["created_at"]).tzinfo is not None


def test_password_is_stored_only_as_an_argon2_hash(client: TestClient, engine: Engine) -> None:
    client.post(REGISTER_URL, json=registration())

    with engine.connect() as connection:
        stored = connection.execute(text("SELECT password_hash FROM users")).scalar_one()
    assert stored.startswith("$argon2id$")
    assert DEFAULT_PASSWORD not in stored


def test_response_never_contains_password_or_hash(client: TestClient) -> None:
    response = client.post(REGISTER_URL, json=registration())

    assert DEFAULT_PASSWORD not in response.text
    assert "password" not in response.text
    assert "argon2" not in response.text


def test_email_is_trimmed_and_its_letter_case_preserved(client: TestClient) -> None:
    response = client.post(REGISTER_URL, json=registration(email="  Jane.Doe@Example.com "))

    assert response.status_code == 201
    assert response.json()["email"] == "Jane.Doe@Example.com"


def test_password_of_exactly_eight_characters_is_accepted(client: TestClient) -> None:
    response = client.post(REGISTER_URL, json=registration(password="8-chars!"))

    assert response.status_code == 201


def test_email_on_a_reserved_test_domain_is_accepted(client: TestClient) -> None:
    response = client.post(REGISTER_URL, json=registration(email="employer@jobboard.test"))

    assert response.status_code == 201


@pytest.mark.parametrize(
    "duplicate", ["candidate@example.com", "CANDIDATE@EXAMPLE.COM", "Candidate@Example.Com"]
)
def test_duplicate_email_is_rejected_ignoring_letter_case(
    client: TestClient, accounts: Accounts, engine: Engine, duplicate: str
) -> None:
    accounts.register("candidate@example.com")

    response = client.post(REGISTER_URL, json=registration(email=duplicate, role="Employer"))

    assert response.status_code == 409
    assert response.json() == {"detail": "An account with this email address already exists."}
    assert user_count(engine) == 1


@pytest.mark.parametrize(
    "email",
    [
        "",
        "not-an-email",
        "user@",
        "@example.com",
        "user example@example.com",
        "a..b@example.com",
        "user@@example.com",
        "user@localhost",
        f"{'x' * 250}@example.com",
    ],
)
def test_invalid_email_is_rejected(client: TestClient, engine: Engine, email: str) -> None:
    response = client.post(REGISTER_URL, json=registration(email=email))

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "email"]
    assert user_count(engine) == 0


@pytest.mark.parametrize("password", ["", "short", "7-chars", "x" * 129])
def test_password_outside_allowed_length_is_rejected(
    client: TestClient, engine: Engine, password: str
) -> None:
    response = client.post(REGISTER_URL, json=registration(password=password))

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "password"]
    assert user_count(engine) == 0


@pytest.mark.parametrize("role", ["", "Admin", "candidate", "EMPLOYER", None, 1])
def test_unknown_role_is_rejected(client: TestClient, engine: Engine, role: object) -> None:
    response = client.post(REGISTER_URL, json=registration(role=role))

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "role"]
    assert user_count(engine) == 0


@pytest.mark.parametrize("missing", ["email", "password", "role"])
def test_missing_field_is_rejected(client: TestClient, missing: str) -> None:
    body = registration()
    del body[missing]

    response = client.post(REGISTER_URL, json=body)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", missing]


def test_non_json_body_is_rejected(client: TestClient) -> None:
    response = client.post(
        REGISTER_URL,
        content="email=a@example.com&password=12345678&role=Candidate",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )

    assert response.status_code == 422


def test_validation_errors_do_not_echo_the_submitted_password(client: TestClient) -> None:
    response = client.post(REGISTER_URL, json=registration(password="secret1"))

    assert response.status_code == 422
    assert "secret1" not in response.text
    error = response.json()["detail"][0]
    assert set(error) == {"loc", "msg", "type"}
