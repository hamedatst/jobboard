"""Authentication of protected endpoints (role and ownership rules: test_applications_api)."""

from collections.abc import AsyncIterator
from datetime import timedelta

import httpx
import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import APIRouter

from app.api.dependencies import CurrentPrincipal
from app.config import Settings
from app.domain import Role
from app.main import create_app
from tests.conftest import issue_token, running_client

# Test-only endpoints that exercise the real dependencies, verifier and error handlers.
probe = APIRouter(prefix="/probe")


@probe.get("/any")
async def any_role(principal: CurrentPrincipal) -> dict[str, object]:
    return {"user_id": principal.user_id, "role": principal.role}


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
    response = await client.get("/probe/any", headers=bearer(issue_token(17, role)))

    assert response.status_code == 200
    assert response.json() == {"user_id": 17, "role": role.value}


async def test_missing_token_is_rejected(client: httpx.AsyncClient) -> None:
    assert_unauthenticated(await client.get("/probe/any"))


@pytest.mark.parametrize(
    "authorization", ["Bearer", "Bearer not-a-jwt", "Basic YWRhOnNlY3JldA==", "bearer"]
)
async def test_malformed_authorization_is_rejected(
    client: httpx.AsyncClient, authorization: str
) -> None:
    assert_unauthenticated(await client.get("/probe/any", headers={"Authorization": authorization}))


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
    assert_unauthenticated(await client.get("/probe/any", headers=bearer(token)))
