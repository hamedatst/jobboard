from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from uuid import uuid4

from argon2 import PasswordHasher
from fastapi.testclient import TestClient
import psycopg
import pytest

from app.main import app

client = TestClient(app)
register = "/api/auth/register"
login = "/api/auth/login"
me = "/api/auth/me"


@pytest.fixture
def account():
    email = f"pilot-{uuid4().hex}@example.test"
    yield {"email": email, "password": "Ab é1234", "role": "Candidate"}
    with psycopg.connect() as conn:
        conn.execute("DELETE FROM users WHERE lower(email) = %s", (email,))


def credentials(account):
    return {key: account[key] for key in ("email", "password")}


def authorization(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.parametrize("role", ["Candidate", "Employer"])
def test_registration_login_and_me(account, role):
    created = client.post(register, json={**account, "role": role, "email": account["email"].upper()})
    assert created.status_code == 201
    user = created.json()
    assert set(user) == {"id", "email", "role", "created_at"}
    assert user["email"] == account["email"] and user["role"] == role

    with psycopg.connect() as conn:
        (password_hash,) = conn.execute("SELECT password_hash FROM users WHERE id=%s", (user["id"],)).fetchone()
        assert password_hash.startswith("$argon2id$")
        assert PasswordHasher().verify(password_hash, account["password"])

    response = client.post(login, json=credentials(account))
    assert response.status_code == 200 and response.headers["Cache-Control"] == "no-store"
    token = response.json()
    assert token["token_type"] == "bearer"
    remaining = datetime.fromisoformat(token["expires_at"]) - datetime.now(timezone.utc)
    assert timedelta(minutes=59) < remaining <= timedelta(hours=1, seconds=2)
    with psycopg.connect() as conn:
        stored = conn.execute("SELECT token_hash FROM access_tokens WHERE user_id=%s", (user["id"],)).fetchone()
        assert stored == (sha256(token["access_token"].encode()).digest(),)

    current = client.get(me, headers=authorization(token["access_token"]))
    assert current.status_code == 200
    assert current.json() == user
    assert current.headers["Cache-Control"] == "no-store"


@pytest.mark.parametrize("change", [
    {"email": "missing-at-sign"}, {"password": "1234567"}, {"role": "Admin"}, {"role": ["Candidate", "Employer"]},
])
def test_invalid_registration(account, change):
    payload = {**account, **change}
    response = client.post(register, json=payload)
    assert response.status_code == 422
    assert payload["password"] not in response.text
    assert client.post(login, json=credentials(account)).status_code == 401


@pytest.mark.parametrize("missing", ["email", "password", "role"])
def test_missing_registration_field(account, missing):
    payload = account.copy()
    del payload[missing]
    response = client.post(register, json=payload)
    assert response.status_code == 422
    assert account["password"] not in response.text


def test_concurrent_case_insensitive_registration(account):
    other = {**account, "email": account["email"].upper(), "password": "Different password", "role": "Employer"}
    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = pool.map(lambda payload: client.post(register, json=payload), [account, other])
    assert sorted([first.status_code, second.status_code]) == [201, 409]
    winner, loser = (account, other) if first.status_code == 201 else (other, account)
    token = client.post(login, json={**credentials(winner), "email": loser["email"]}).json()["access_token"]
    assert client.get(me, headers=authorization(token)).json()["role"] == winner["role"]
    assert client.post(login, json=credentials(loser)).status_code == 401


def test_login_failures(account):
    assert client.post(register, json=account).status_code == 201
    for fields in ({"email": "absent@example.test"}, {"password": "wrong"}):
        response = client.post(login, json={**credentials(account), **fields})
        assert response.status_code == 401
        assert response.json() == {"detail": "Incorrect email or password."}
    for payload in ({"email": account["email"]}, {**credentials(account), "email": "bad"}, account):
        assert client.post(login, json=payload).status_code == 422


@pytest.mark.parametrize("headers", [{}, authorization("unknown"), {"Authorization": "Basic wrong-scheme"}])
def test_me_requires_valid_bearer(headers):
    response = client.get(me, headers=headers)
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_expired_token_and_independent_logins(account):
    assert client.post(register, json=account).status_code == 201
    first, second = [client.post(login, json=credentials(account)).json()["access_token"] for _ in range(2)]
    assert first != second
    for token in (first, second):
        assert client.get(me, headers=authorization(token)).status_code == 200
    with psycopg.connect() as conn:
        conn.execute("UPDATE access_tokens SET expires_at=now() WHERE token_hash=%s", (sha256(first.encode()).digest(),))
    assert client.get(me, headers=authorization(first)).status_code == 401
    assert client.get(me, headers=authorization(second)).status_code == 200
