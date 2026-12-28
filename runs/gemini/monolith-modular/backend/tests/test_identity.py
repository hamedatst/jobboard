"""Tests for M2 accounts and access: registration, login, /me, and authorization."""

from collections.abc import Generator
from datetime import datetime, timedelta
from pathlib import Path
from typing import Annotated

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import applications.data.models  # noqa: F401
import identity.data.models  # noqa: F401
import jobs.data.models  # noqa: F401
from composition.app import create_app
from identity.data.models import User
from identity.public import UserRole, UserSummary, get_user_by_id, get_users_by_ids
from identity.service.security import issue_access_token
from shared.config import Settings, get_settings
from shared.database import Base, get_db
from shared.security import AuthenticatedPrincipal, require_roles


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret_key="test-secret-key-with-sufficient-length-for-hs256",
        jwt_algorithm="HS256",
        access_token_expire_minutes=60,
    )


@pytest.fixture()
def db_session_factory(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "identity_test.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    try:
        yield factory
    finally:
        engine.dispose()


@pytest.fixture()
def app(
    db_session_factory: sessionmaker[Session],
    test_settings: Settings,
) -> FastAPI:
    application = create_app(settings=test_settings)

    def _override_get_db() -> Generator[Session, None, None]:
        session = db_session_factory()
        try:
            yield session
        finally:
            session.close()

    application.dependency_overrides[get_db] = _override_get_db
    application.dependency_overrides[get_settings] = lambda: test_settings
    return application


@pytest.fixture()
def client(app: FastAPI) -> Generator[TestClient, None, None]:
    with TestClient(app) as test_client:
        yield test_client


def test_register_candidate_and_employer_hashes_password_and_hides_secrets(
    client: TestClient,
    db_session_factory: sessionmaker[Session],
) -> None:
    candidate_resp = client.post(
        "/api/auth/register",
        json={
            "email": "Candidate@Example.com",
            "password": "secure-password-123",
            "role": "Candidate",
        },
    )
    assert candidate_resp.status_code == 201
    candidate_body = candidate_resp.json()
    assert isinstance(candidate_body["id"], int)
    assert candidate_body["email"].lower() == "candidate@example.com"
    assert candidate_body["role"] == "Candidate"
    assert "password" not in candidate_body
    assert "password_hash" not in candidate_body
    parsed_created = datetime.fromisoformat(candidate_body["created_at"])
    assert parsed_created.tzinfo is not None

    employer_resp = client.post(
        "/api/auth/register",
        json={
            "email": "employer@example.com",
            "password": "another-secure-password",
            "role": "Employer",
        },
    )
    assert employer_resp.status_code == 201
    assert employer_resp.json()["role"] == "Employer"

    # Confirm password is stored hashed (Argon2id), never plaintext
    with db_session_factory() as session:
        stored = session.scalar(select(User).where(User.id == candidate_body["id"]))
        assert stored is not None
        assert stored.password_hash != "secure-password-123"
        assert stored.password_hash.startswith("$argon2id$")


def test_register_rejects_case_insensitive_duplicate_email(client: TestClient) -> None:
    first = client.post(
        "/api/auth/register",
        json={
            "email": "Alice@Example.com",
            "password": "password123",
            "role": "Candidate",
        },
    )
    assert first.status_code == 201

    duplicate_lower = client.post(
        "/api/auth/register",
        json={
            "email": "alice@example.com",
            "password": "different-password",
            "role": "Employer",
        },
    )
    assert duplicate_lower.status_code == 409

    duplicate_upper = client.post(
        "/api/auth/register",
        json={
            "email": "ALICE@EXAMPLE.COM",
            "password": "different-password",
            "role": "Candidate",
        },
    )
    assert duplicate_upper.status_code == 409


@pytest.mark.parametrize(
    "payload",
    [
        {"email": "not-an-email", "password": "password123", "role": "Candidate"},
        {"email": "short@example.com", "password": "short77", "role": "Candidate"},
        {"email": "badrole@example.com", "password": "password123", "role": "Admin"},
        {"email": "missingpass@example.com", "role": "Employer"},
        {"password": "password123", "role": "Employer"},
    ],
)
def test_register_rejects_invalid_input_with_422(
    client: TestClient,
    payload: dict[str, str],
) -> None:
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 422


def test_login_and_me_workflow_with_case_insensitive_email(client: TestClient) -> None:
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "User.One@Example.com",
            "password": "strong-password-99",
            "role": "Candidate",
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["id"]

    login = client.post(
        "/api/auth/login",
        json={
            "email": "user.one@example.com",
            "password": "strong-password-99",
        },
    )
    assert login.status_code == 200
    login_body = login.json()
    assert isinstance(login_body["access_token"], str)
    assert len(login_body["access_token"]) > 20
    assert "password_hash" not in login.text

    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {login_body['access_token']}"},
    )
    assert me.status_code == 200
    me_body = me.json()
    assert me_body["id"] == user_id
    assert me_body["email"].lower() == "user.one@example.com"
    assert me_body["role"] == "Candidate"
    assert "password_hash" not in me_body

    # Client-side logout semantics: previously issued token remains valid until expiration
    me_again = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {login_body['access_token']}"},
    )
    assert me_again.status_code == 200


def test_login_rejects_invalid_credentials_with_401(client: TestClient) -> None:
    client.post(
        "/api/auth/register",
        json={
            "email": "valid@example.com",
            "password": "correct-password",
            "role": "Employer",
        },
    )

    wrong_pass = client.post(
        "/api/auth/login",
        json={"email": "valid@example.com", "password": "wrong"},
    )
    assert wrong_pass.status_code == 401

    unknown_email = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "correct-password"},
    )
    assert unknown_email.status_code == 401


def test_me_rejects_missing_malformed_tampered_and_expired_tokens(
    client: TestClient,
    test_settings: Settings,
) -> None:
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Basic abc"}).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer "}).status_code == 401
    assert (
        client.get(
            "/api/auth/me",
            headers={"Authorization": "Bearer invalid.jwt.token"},
        ).status_code
        == 401
    )

    reg = client.post(
        "/api/auth/register",
        json={
            "email": "expired@example.com",
            "password": "valid-password",
            "role": "Candidate",
        },
    )
    user_id = reg.json()["id"]

    expired_token = issue_access_token(
        user_id=user_id,
        email="expired@example.com",
        role="Candidate",
        settings=test_settings,
        expires_delta=timedelta(seconds=-10),
    )
    assert (
        client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"}).status_code
        == 401
    )

    wrong_secret_settings = Settings(
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret_key="a-completely-different-secret-key-for-testing",
        jwt_algorithm="HS256",
        access_token_expire_minutes=60,
    )
    wrong_secret_token = issue_access_token(
        user_id=user_id,
        email="expired@example.com",
        role="Candidate",
        settings=wrong_secret_settings,
    )
    assert (
        client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {wrong_secret_token}"},
        ).status_code
        == 401
    )


def test_role_based_authorization_enforces_401_and_403(
    app: FastAPI,
    client: TestClient,
) -> None:
    @app.get("/api/_test/employer-only")
    def employer_only(
        principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.EMPLOYER))],
    ) -> dict[str, object]:
        return {"user_id": principal.user_id, "role": principal.role}

    @app.get("/api/_test/candidate-only")
    def candidate_only(
        principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.CANDIDATE))],
    ) -> dict[str, object]:
        return {"user_id": principal.user_id, "role": principal.role}

    client.post(
        "/api/auth/register",
        json={"email": "cand@example.com", "password": "password123", "role": "Candidate"},
    )
    client.post(
        "/api/auth/register",
        json={"email": "emp@example.com", "password": "password123", "role": "Employer"},
    )

    cand_token = client.post(
        "/api/auth/login",
        json={"email": "cand@example.com", "password": "password123"},
    ).json()["access_token"]
    emp_token = client.post(
        "/api/auth/login",
        json={"email": "emp@example.com", "password": "password123"},
    ).json()["access_token"]

    assert client.get("/api/_test/employer-only").status_code == 401
    assert (
        client.get(
            "/api/_test/employer-only",
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/_test/employer-only",
            headers={"Authorization": f"Bearer {emp_token}"},
        ).status_code
        == 200
    )
    assert (
        client.get(
            "/api/_test/candidate-only",
            headers={"Authorization": f"Bearer {emp_token}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/_test/candidate-only",
            headers={"Authorization": f"Bearer {cand_token}"},
        ).status_code
        == 200
    )


def test_identity_public_interface_returns_safe_summaries(
    client: TestClient,
    db_session_factory: sessionmaker[Session],
) -> None:
    created = client.post(
        "/api/auth/register",
        json={"email": "public@example.com", "password": "password123", "role": "Candidate"},
    ).json()

    with db_session_factory() as session:
        summary = get_user_by_id(session, created["id"])
        assert summary == UserSummary(
            id=created["id"],
            email=created["email"],
            role=UserRole.CANDIDATE,
        )
        assert not hasattr(summary, "password_hash")

        batch = get_users_by_ids(session, [created["id"], 99999])
        assert batch == {created["id"]: summary}
        assert get_user_by_id(session, 99999) is None


def test_rfc2606_test_domain_accounts_full_m2_workflow(client: TestClient) -> None:
    """Verify `.test` emails succeed for M2-01, M2-02, M2-03, M2-06, M2-07, and /me."""
    candidate_reg = client.post(
        "/api/auth/register",
        json={
            "email": "candidate@example.test",
            "password": "secure-password-123",
            "role": "Candidate",
        },
    )
    assert candidate_reg.status_code == 201
    assert candidate_reg.json()["email"] == "candidate@example.test"
    assert candidate_reg.json()["role"] == "Candidate"

    employer_reg = client.post(
        "/api/auth/register",
        json={
            "email": "owner@example.test",
            "password": "secure-password-456",
            "role": "Employer",
        },
    )
    assert employer_reg.status_code == 201
    assert employer_reg.json()["email"] == "owner@example.test"
    assert employer_reg.json()["role"] == "Employer"

    dup_reg = client.post(
        "/api/auth/register",
        json={
            "email": "CANDIDATE@EXAMPLE.TEST",
            "password": "another-password-123",
            "role": "Candidate",
        },
    )
    assert dup_reg.status_code == 409

    valid_login = client.post(
        "/api/auth/login",
        json={
            "email": "candidate@example.test",
            "password": "secure-password-123",
        },
    )
    assert valid_login.status_code == 200
    token = valid_login.json()["access_token"]
    assert isinstance(token, str) and len(token) > 20

    me_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "candidate@example.test"
    assert me_resp.json()["role"] == "Candidate"

    invalid_login = client.post(
        "/api/auth/login",
        json={
            "email": "candidate@example.test",
            "password": "wrong-password",
        },
    )
    assert invalid_login.status_code == 401
