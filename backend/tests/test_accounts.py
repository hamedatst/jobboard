from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import psycopg
import pytest

from applications.main import app as applications
from identity import repository
from identity.accounts import TOKEN_LIFETIME, hasher
from identity.main import app as identity
from identity.models import Credentials, User
from jobs.main import app as jobs
from shared.access import ALGORITHM, AUDIENCE, ISSUER, Role

pytestmark = pytest.mark.anyio
TEST_KEY = "isolated-test-key-with-at-least-thirty-two-bytes"
REGISTER = "/api/auth/register"
LOGIN = "/api/auth/login"
ME = "/api/auth/me"
DETAILS = {"email": "Person@Example.test", "password": "space pw", "role": "Candidate"}


@pytest.fixture(autouse=True)
def local_key(monkeypatch):
    monkeypatch.setenv("ACCESS_TOKEN_SECRET", TEST_KEY)


@pytest.fixture
def users(monkeypatch):
    records: dict[str, Credentials] = {}

    def create(email, password_hash, role):
        if email in records:
            return None
        user = User(id=uuid4(), email=email, role=role)
        records[email] = Credentials(**user.model_dump(), password_hash=password_hash)
        return user

    def find(user_id):
        return next(
            (record for record in records.values() if record.id == user_id), None
        )

    monkeypatch.setattr(repository, "create_user", create)
    monkeypatch.setattr(repository, "credentials_for", records.get)
    monkeypatch.setattr(repository, "find_user", find)
    return records


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.parametrize("role", list(Role))
async def test_register_login_and_current_user(asgi_client, users, role):
    async with asgi_client(identity) as client:
        created = await client.post(REGISTER, json={**DETAILS, "role": role})
        assert created.status_code == 201
        user = created.json()
        assert set(user) == {"id", "email", "role"}
        assert user["role"] == role
        assert user["email"] == "person@example.test"
        stored = users[user["email"]].password_hash
        assert stored.startswith("$argon2id$")
        assert hasher.verify(stored, DETAILS["password"])
        duplicate = await client.post(
            REGISTER, json={**DETAILS, "email": "PERSON@example.TEST"}
        )
        assert duplicate.status_code == 409
        logged_in = await client.post(
            LOGIN,
            json={"email": "PERSON@example.test", "password": DETAILS["password"]},
        )
        assert logged_in.status_code == 200
        assert logged_in.headers["cache-control"] == "no-store"
        token = logged_in.json()["access_token"]
        claims = jwt.decode(
            token, TEST_KEY, algorithms=[ALGORITHM], audience=AUDIENCE, issuer=ISSUER
        )
        assert claims["exp"] - claims["iat"] == TOKEN_LIFETIME.total_seconds()
        assert claims["sub"] == user["id"] and claims["role"] == role
        response = await client.get(
            ME, headers=bearer(token), params={"id": str(uuid4())}
        )
        assert response.status_code == 200 and response.json() == user
        assert (await client.post("/api/auth/logout")).status_code == 404
        assert (await client.get(ME, headers=bearer(token))).json() == user
        users.clear()
        assert (await client.get(ME, headers=bearer(token))).status_code == 401


@pytest.mark.parametrize(
    "changes",
    [
        {"email": "invalid"},
        {"password": "abcdefg"},
        {"password": None},
        {"role": "Admin"},
        {"role": ["Candidate", "Employer"]},
        {"email": None},
        {"unexpected": True},
    ],
)
async def test_rejects_invalid_registration(asgi_client, users, changes):
    details = {**DETAILS, **changes}
    async with asgi_client(identity) as client:
        response = await client.post(REGISTER, json=details)
    assert response.status_code == 422
    assert DETAILS["password"] not in response.text
    assert "abcdefg" not in response.text
    assert not users


async def test_invalid_login(asgi_client, users):
    async with asgi_client(identity) as client:
        await client.post(REGISTER, json=DETAILS)
        for email in (DETAILS["email"], "absent@example.test"):
            response = await client.post(
                LOGIN, json={"email": email, "password": "wrong"}
            )
            assert response.status_code == 401
            assert response.json() == {"detail": "Invalid credentials"}
        assert (
            await client.post(LOGIN, json={"email": DETAILS["email"]})
        ).status_code == 422


def issue_token(role="Candidate", **changes):
    now = datetime.now(UTC)
    claims = {
        "sub": str(uuid4()),
        "role": role,
        "iss": ISSUER,
        "aud": AUDIENCE,
        "iat": now,
        "exp": now + timedelta(minutes=5),
        **changes,
    }
    return jwt.encode(claims, TEST_KEY, algorithm=ALGORITHM)


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Basic abc"},
        bearer("invalid"),
        bearer(issue_token(exp=1)),
        bearer(issue_token(role="unknown")),
        bearer(issue_token(sub="invalid")),
        bearer(issue_token(aud="other")),
        bearer(issue_token(iss="other")),
        bearer(jwt.encode({"sub": str(uuid4())}, TEST_KEY, algorithm=ALGORITHM)),
    ],
)
async def test_invalid_authentication(asgi_client, headers):
    async with asgi_client(identity) as client:
        response = await client.get(ME, headers=headers)
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    ("app", "method", "path", "required"),
    [
        (jobs, "POST", "/api/jobs", "Employer"),
        (jobs, "PATCH", "/api/jobs/7", "Employer"),
        (jobs, "GET", "/api/employer/jobs", "Employer"),
        (applications, "POST", "/api/jobs/7/applications", "Candidate"),
        (applications, "GET", "/api/me/applications", "Candidate"),
        (applications, "GET", "/api/jobs/7/applications", "Employer"),
        (applications, "PATCH", "/api/applications/7/status", "Employer"),
    ],
)
async def test_local_service_permissions(asgi_client, app, method, path, required):
    other = "Candidate" if required == "Employer" else "Employer"
    async with asgi_client(app) as client:
        assert (await client.request(method, path)).status_code == 401
        assert (
            await client.request(method, path, headers=bearer(issue_token(other)))
        ).status_code == 403
        # Authorized jobs requests now reach the M3 handlers and validate input.
        response = await client.request(
            method, path, headers=bearer(issue_token(required)), params={"page": 0}
        )
        assert response.status_code == (422 if app is jobs else 404)


async def test_foreign_signing_key_is_rejected(asgi_client, monkeypatch):
    token = issue_token("Employer")
    monkeypatch.setenv(
        "ACCESS_TOKEN_SECRET", "different-signing-key-with-at-least-32-bytes"
    )
    async with asgi_client(jobs) as client:
        assert (
            await client.post("/api/jobs", headers=bearer(token))
        ).status_code == 401


async def test_database_failure_does_not_disclose_details(asgi_client, monkeypatch):
    def offline(email):
        raise psycopg.OperationalError("private connection details")

    monkeypatch.setattr(repository, "credentials_for", offline)
    async with asgi_client(identity) as client:
        response = await client.post(
            LOGIN, json={"email": DETAILS["email"], "password": DETAILS["password"]}
        )
    assert response.status_code == 503
    assert "private" not in response.text
