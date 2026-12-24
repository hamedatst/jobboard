"""Local access-token verification (role and ownership rules: see test_jobs_api.py)."""

from collections.abc import AsyncIterator
from datetime import timedelta

import httpx
import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import APIRouter

from app.api.dependencies import CurrentPrincipal, OptionalPrincipal
from app.config import Settings
from app.domain import Role
from app.main import create_app
from tests.conftest import issue_token, running_client

# Test-only endpoints that exercise the real dependencies, verifier and error handlers.
probe = APIRouter(prefix="/probe")


@probe.get("/required")
async def required(principal: CurrentPrincipal) -> dict[str, object]:
    return {"user_id": principal.user_id, "role": principal.role}


@probe.get("/optional")
async def optional(principal: OptionalPrincipal) -> dict[str, object]:
    return {"user_id": principal.user_id if principal else None}


@pytest.fixture
async def client(settings: Settings) -> AsyncIterator[httpx.AsyncClient]:
    app = create_app(settings)
    app.include_router(probe)
    async with running_client(app) as client:
        yield client


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def assert_unauthenticated(response: httpx.Response) -> None:
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert response.json() == {"detail": "Authentication required: provide a valid access token."}


@pytest.mark.parametrize("role", list(Role))
async def test_valid_token_identifies_the_caller(client: httpx.AsyncClient, role: Role) -> None:
    response = await client.get("/probe/required", headers=bearer(issue_token(17, role)))

    assert response.status_code == 200
    assert response.json() == {"user_id": 17, "role": role.value}


async def test_missing_token_is_rejected(client: httpx.AsyncClient) -> None:
    assert_unauthenticated(await client.get("/probe/required"))


@pytest.mark.parametrize(
    "authorization", ["Bearer", "Bearer not-a-jwt", "Basic YWRhOnNlY3JldA==", "bearer"]
)
async def test_malformed_authorization_is_rejected(
    client: httpx.AsyncClient, authorization: str
) -> None:
    response = await client.get("/probe/required", headers={"Authorization": authorization})

    assert_unauthenticated(response)


@pytest.mark.parametrize(
    "token",
    [
        issue_token(1, Role.CANDIDATE, lifetime=-timedelta(minutes=1)),
        issue_token(1, Role.CANDIDATE, key=Ed25519PrivateKey.generate()),
        issue_token(1, Role.CANDIDATE, iss="someone-else"),
        issue_token(1, Role.CANDIDATE, aud="another-api"),
        issue_token(1, "Admin"),
        issue_token(1, Role.CANDIDATE, sub="not-a-number"),
    ],
    ids=["expired", "foreign-key", "issuer", "audience", "role", "subject"],
)
async def test_invalid_tokens_are_rejected(client: httpx.AsyncClient, token: str) -> None:
    assert_unauthenticated(await client.get("/probe/required", headers=bearer(token)))


async def test_optional_authentication_allows_anonymous_callers(
    client: httpx.AsyncClient,
) -> None:
    anonymous = await client.get("/probe/optional")
    identified = await client.get("/probe/optional", headers=bearer(issue_token(5, Role.EMPLOYER)))

    assert anonymous.json() == {"user_id": None}
    assert identified.json() == {"user_id": 5}


async def test_optional_authentication_still_rejects_invalid_tokens(
    client: httpx.AsyncClient,
) -> None:
    expired = issue_token(5, Role.EMPLOYER, lifetime=-timedelta(minutes=1))

    assert_unauthenticated(await client.get("/probe/optional", headers=bearer(expired)))
