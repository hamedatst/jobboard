from datetime import timedelta
from hashlib import sha256
from typing import Annotated
from unittest.mock import patch

import pytest
from argon2 import PasswordHasher
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from identity import repository
from identity.public import Role, User, require_role
from main import app

ACCOUNT = {
    "email": "Alice@Example.test",
    "password": " eight words ",
    "role": "Candidate",
}


@pytest.fixture
def client():
    with TestClient(app) as client:
        yield client


@pytest.mark.parametrize("role", ["Candidate", "Employer"])
def test_account_lifecycle(client, role):
    user = User(id=1, email="alice@example.test", role=role)
    with patch.object(repository, "insert_user", return_value=user) as insert:
        result = client.post("/api/auth/register", json=ACCOUNT | {"role": role})
        assert result.status_code == 201
        assert result.json() == {"id": 1, "email": user.email, "role": role}
        email, stored_hash, stored_role = insert.call_args.args
        assert (email, stored_role) == (user.email, role)
        assert stored_hash.startswith("$argon2id$")
        assert PasswordHasher().verify(stored_hash, ACCOUNT["password"])

    with (
        patch.object(
            repository, "credentials", return_value=(user.id, stored_hash)
        ) as lookup,
        patch.object(repository, "store_token") as store,
    ):
        result = client.post(
            "/api/auth/login",
            json={"email": " ALICE@example.test ", "password": ACCOUNT["password"]},
        )
        assert result.status_code == 200
        assert result.headers["cache-control"] == "no-store"
        lookup.assert_called_once_with(user.email)
        token = result.json()["access_token"]
        digest = sha256(token.encode()).digest()
        store.assert_called_once_with(digest, user.id, timedelta(hours=1))
        assert result.json()["expires_in"] == 3600

    with patch.object(repository, "user_for_token", return_value=user) as resolve:
        result = client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {token}"}
        )
        assert result.status_code == 200
        assert result.json() == user.model_dump()
        resolve.assert_called_once_with(digest)


@pytest.mark.parametrize(
    "change",
    [
        {"password": "short"},
        {"role": "Admin"},
        {"role": ["Candidate", "Employer"]},
        {"email": "not-an-address"},
        {"password": None},
        {"extra": "value"},
    ],
)
def test_registration_validation_redacts_input(client, change):
    body = ACCOUNT | change
    with patch.object(repository, "insert_user") as insert:
        result = client.post("/api/auth/register", json=body)
    assert result.status_code == 422
    assert result.json() == {"detail": "Check the submitted fields."}
    insert.assert_not_called()


def test_duplicate_registration(client):
    with patch.object(repository, "insert_user", return_value=None):
        assert client.post("/api/auth/register", json=ACCOUNT).status_code == 409


@pytest.mark.parametrize("known", [True, False])
def test_denies_bad_credentials(client, known):
    credentials = (1, PasswordHasher().hash(ACCOUNT["password"])) if known else None
    with (
        patch.object(repository, "credentials", return_value=credentials),
        patch.object(repository, "store_token") as store,
    ):
        result = client.post(
            "/api/auth/login", json={"email": ACCOUNT["email"], "password": "wrong"}
        )
    assert result.status_code == 401
    assert result.json() == {"detail": "Incorrect email or password."}
    store.assert_not_called()


@pytest.mark.parametrize(
    "header", ["", "Basic credentials", "Bearer", "Bearer unknown"]
)
def test_me_requires_valid_bearer(client, header):
    with patch.object(repository, "user_for_token", return_value=None):
        result = client.get("/api/auth/me", headers={"Authorization": header})
    assert result.status_code == 401
    assert result.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize("required", list(Role))
def test_public_role_dependency(required):
    protected = FastAPI()

    @protected.get("/protected")
    def protected_operation(user: Annotated[User, Depends(require_role(required))]):
        return user

    with TestClient(protected) as client:
        assert client.get("/protected").status_code == 401
        for role in Role:
            account = User(id=1, email="alice@example.test", role=role)
            with patch.object(repository, "user_for_token", return_value=account):
                result = client.get(
                    "/protected", headers={"Authorization": "Bearer token"}
                )
            assert result.status_code == (200 if required == role else 403)
