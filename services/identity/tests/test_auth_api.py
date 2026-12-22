"""HTTP behaviour of registration, login and current-user lookup."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings
from app.db.models import OutboxEvent, User
from app.domain import Role
from app.main import create_app
from app.security.tokens import AccessTokenIssuer, AccessTokenVerifier
from tests.conftest import PRIVATE_KEY, SIGNING_KEY, fast_password_hasher, running_client

PASSWORD = "correct horse battery"
BEARER_CHALLENGE = "Bearer"


def registration(
    email: object = "ada@example.com", role: object = "Candidate", **overrides: object
) -> dict[str, Any]:
    return {"email": email, "password": PASSWORD, "role": role, **overrides}


async def register(client: httpx.AsyncClient, **kwargs: Any) -> httpx.Response:
    return await client.post("/api/auth/register", json=registration(**kwargs))


async def login(client: httpx.AsyncClient, email: str, password: str = PASSWORD) -> httpx.Response:
    return await client.post("/api/auth/login", json={"email": email, "password": password})


async def access_token(client: httpx.AsyncClient, email: str = "ada@example.com") -> str:
    response = await login(client, email)
    assert response.status_code == 200
    token: str = response.json()["access_token"]
    return token


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def issuer(settings: Settings, **overrides: Any) -> AccessTokenIssuer:
    options: dict[str, Any] = {
        "issuer": settings.jwt_issuer,
        "audience": settings.jwt_audience,
        "ttl": settings.access_token_ttl,
    } | overrides
    key = options.pop("key", SIGNING_KEY)
    return AccessTokenIssuer(key, **options)


# --- Registration ---------------------------------------------------------------------------


@pytest.mark.parametrize("role", ["Candidate", "Employer"])
async def test_register_creates_account_and_returns_public_user(
    client: httpx.AsyncClient, role: str
) -> None:
    response = await register(client, email="  Ada@Example.com ", role=role)

    assert response.status_code == 201
    body = response.json()
    assert body == {"id": body["id"], "email": "Ada@Example.com", "role": role}
    assert isinstance(body["id"], int)
    assert PASSWORD not in response.text


async def test_register_stores_only_an_argon2id_hash(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await register(client)

    async with session_factory() as session:
        user = (await session.scalars(select(User))).one()
    assert user.password_hash.startswith("$argon2id$")
    assert PASSWORD not in user.password_hash


async def test_register_records_user_registered_event(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    user_id = (await register(client, role="Employer")).json()["id"]

    async with session_factory() as session:
        event = (await session.scalars(select(OutboxEvent))).one()
    assert event.event_type == "user.registered"
    assert event.published_at is None
    assert event.payload == {
        "user_id": user_id,
        "email": "ada@example.com",
        "role": "Employer",
    }
    assert PASSWORD not in json.dumps(event.payload)


@pytest.mark.parametrize("duplicate", ["ada@example.com", "ADA@Example.COM", " ada@example.com"])
async def test_register_rejects_duplicate_email_case_insensitively(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession], duplicate: str
) -> None:
    assert (await register(client)).status_code == 201

    response = await register(client, email=duplicate, role="Employer")

    assert response.status_code == 409
    assert response.json() == {"detail": "An account with this email address already exists."}
    async with session_factory() as session:
        assert len((await session.scalars(select(User))).all()) == 1
        assert len((await session.scalars(select(OutboxEvent))).all()) == 1


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        (registration(email="not-an-email"), "email"),
        (registration(email="ada@localhost"), "email"),
        (registration(email="ada @example.com"), "email"),
        (registration(email=""), "email"),
        (registration(email=f"{'a' * 245}@example.com"), "email"),
        (registration(password="seven77"), "password"),
        (registration(password="x" * 129), "password"),
        (registration(role="Admin"), "role"),
        (registration(role="candidate"), "role"),
        (registration(role=None), "role"),
        ({"password": PASSWORD, "role": "Candidate"}, "email"),
        ({"email": "ada@example.com", "role": "Candidate"}, "password"),
        ({"email": "ada@example.com", "password": PASSWORD}, "role"),
        (registration(email=123), "email"),
    ],
)
async def test_register_rejects_invalid_input(
    client: httpx.AsyncClient, payload: dict[str, Any], field: str
) -> None:
    response = await client.post("/api/auth/register", json=payload)

    assert response.status_code == 422
    errors = response.json()["detail"]
    assert [error["loc"] for error in errors] == [["body", field]]
    assert set(errors[0]) == {"loc", "msg", "type"}


async def test_register_accepts_password_of_exactly_eight_characters(
    client: httpx.AsyncClient,
) -> None:
    response = await client.post("/api/auth/register", json=registration(password="eight888"))

    assert response.status_code == 201


async def test_validation_errors_never_echo_submitted_values(client: httpx.AsyncClient) -> None:
    secret = "s3cret!"  # too short, so it is rejected
    response = await client.post("/api/auth/register", json=registration(password=secret))

    assert response.status_code == 422
    assert secret not in response.text


async def test_register_rejects_malformed_json(client: httpx.AsyncClient) -> None:
    response = await client.post(
        "/api/auth/register",
        content=b'{"email": ',
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422


async def test_register_returns_503_when_database_is_unavailable(tmp_path: Path) -> None:
    unreachable = f"sqlite+aiosqlite:///{tmp_path / 'missing-dir' / 'db.sqlite'}"
    settings = Settings(database_url=unreachable, events_enabled=False, jwt_private_key=PRIVATE_KEY)
    app = create_app(settings, password_hasher=fast_password_hasher())

    async with running_client(app) as client:
        response = await register(client)

    assert response.status_code == 503
    assert response.json() == {"detail": "The service is temporarily unavailable."}


# --- Login ----------------------------------------------------------------------------------


async def test_login_returns_access_token_and_user(
    client: httpx.AsyncClient, settings: Settings
) -> None:
    user = (await register(client, role="Employer")).json()

    response = await login(client, "ada@example.com")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"access_token", "token_type", "expires_in", "user"}
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == settings.access_token_ttl_minutes * 60
    assert body["user"] == user
    verifier = AccessTokenVerifier(
        SIGNING_KEY.public_key(), issuer=settings.jwt_issuer, audience=settings.jwt_audience
    )
    principal = verifier.verify(body["access_token"])
    assert (principal.user_id, principal.role) == (user["id"], Role.EMPLOYER)


async def test_login_email_is_case_insensitive_and_trimmed(client: httpx.AsyncClient) -> None:
    await register(client, email="Ada@Example.com")

    response = await login(client, "  ADA@example.COM ")

    assert response.status_code == 200
    assert response.json()["user"]["email"] == "Ada@Example.com"


@pytest.mark.parametrize(
    ("email", "password"),
    [
        ("ada@example.com", "wrong password"),
        ("ada@example.com", PASSWORD.upper()),
        ("nobody@example.com", PASSWORD),
    ],
)
async def test_login_rejects_invalid_credentials_without_saying_which(
    client: httpx.AsyncClient, email: str, password: str
) -> None:
    await register(client)

    response = await login(client, email, password)

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == BEARER_CHALLENGE
    assert response.json() == {"detail": "Incorrect email or password."}


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"email": "ada@example.com"},
        {"password": PASSWORD},
        {"email": "   ", "password": PASSWORD},
        {"email": "ada@example.com", "password": ""},
    ],
)
async def test_login_rejects_incomplete_input(
    client: httpx.AsyncClient, payload: dict[str, str]
) -> None:
    response = await client.post("/api/auth/login", json=payload)

    assert response.status_code == 422


# --- Current user ---------------------------------------------------------------------------


async def test_me_returns_the_authenticated_user(client: httpx.AsyncClient) -> None:
    user = (await register(client)).json()
    token = await access_token(client)

    response = await client.get("/api/auth/me", headers=bearer(token))

    assert response.status_code == 200
    assert response.json() == user


async def test_tokens_stay_valid_until_expiry_because_logout_is_client_side(
    client: httpx.AsyncClient,
) -> None:
    await register(client)
    token = await access_token(client)

    # The frontend "logs out" by discarding the token; the backend keeps no session state.
    for _ in range(2):
        assert (await client.get("/api/auth/me", headers=bearer(token))).status_code == 200


async def _assert_unauthenticated(response: httpx.Response) -> None:
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == BEARER_CHALLENGE
    assert response.json() == {"detail": "Authentication required: provide a valid access token."}


async def test_me_requires_a_token(client: httpx.AsyncClient) -> None:
    await _assert_unauthenticated(await client.get("/api/auth/me"))


@pytest.mark.parametrize(
    "authorization",
    ["Bearer", "Bearer not-a-jwt", "Basic YWRhOnNlY3JldA==", "Token abc.def.ghi"],
)
async def test_me_rejects_malformed_authorization(
    client: httpx.AsyncClient, authorization: str
) -> None:
    response = await client.get("/api/auth/me", headers={"Authorization": authorization})

    await _assert_unauthenticated(response)


async def test_me_rejects_expired_token(client: httpx.AsyncClient, settings: Settings) -> None:
    user_id = (await register(client)).json()["id"]
    two_hours_ago = datetime.now(UTC) - timedelta(hours=2)
    token = issuer(settings, clock=lambda: two_hours_ago).issue(user_id, Role.CANDIDATE)

    await _assert_unauthenticated(await client.get("/api/auth/me", headers=bearer(token.value)))


@pytest.mark.parametrize(
    "overrides",
    [
        {"key": Ed25519PrivateKey.generate()},
        {"issuer": "someone-else"},
        {"audience": "another-api"},
    ],
)
async def test_me_rejects_tokens_not_issued_for_this_platform(
    client: httpx.AsyncClient, settings: Settings, overrides: dict[str, Any]
) -> None:
    user_id = (await register(client)).json()["id"]
    token = issuer(settings, **overrides).issue(user_id, Role.CANDIDATE)

    await _assert_unauthenticated(await client.get("/api/auth/me", headers=bearer(token.value)))


async def test_me_rejects_token_of_deleted_account(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await register(client)
    token = await access_token(client)
    async with session_factory() as session, session.begin():
        await session.execute(delete(OutboxEvent))
        await session.execute(delete(User))

    await _assert_unauthenticated(await client.get("/api/auth/me", headers=bearer(token)))
