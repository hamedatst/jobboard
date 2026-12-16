"""Integration and unit tests for registration, login, /api/auth/me, and authorization."""

from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.db.models  # noqa: F401
from app.api.dependencies import require_candidate, require_employer
from app.core.config import Settings, get_settings
from app.core.security import create_access_token
from app.db.base import Base
from app.db.models.user import User
from app.db.session import get_db
from app.main import create_app
from app.services.auth_service import AuthenticatedUser, AuthService
from app.services.exceptions import InsufficientPermissionsError

TEST_SECRET_KEY = "unit-test-secret-key-for-m2"


def _build_test_client() -> tuple[TestClient, sessionmaker[Session]]:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    test_settings = Settings(
        database_url="sqlite:///:memory:",
        secret_key=TEST_SECRET_KEY,
        access_token_expire_minutes=60,
    )
    app = create_app(settings=test_settings)

    def override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: test_settings

    # Test-only routes to verify reusable role-based authorization dependencies end-to-end.
    @app.get("/api/_test/employer-only")
    def employer_only_endpoint(
        user: AuthenticatedUser = Depends(require_employer),
    ) -> dict[str, str]:
        return {"email": user.email, "role": user.role.value}

    @app.get("/api/_test/candidate-only")
    def candidate_only_endpoint(
        user: AuthenticatedUser = Depends(require_candidate),
    ) -> dict[str, str]:
        return {"email": user.email, "role": user.role.value}

    return TestClient(app), session_factory


def test_register_candidate_and_employer_hashes_password_and_hides_credentials() -> None:
    client, session_factory = _build_test_client()

    candidate_resp = client.post(
        "/api/auth/register",
        json={
            "email": "Candidate.One@Example.com",
            "password": "Password123!",
            "role": "Candidate",
        },
    )
    assert candidate_resp.status_code == 201
    candidate_body = candidate_resp.json()
    assert isinstance(candidate_body["id"], int)
    assert candidate_body["email"] == "candidate.one@example.com"
    assert candidate_body["role"] == "Candidate"
    assert datetime.fromisoformat(candidate_body["created_at"]).tzinfo is not None
    assert "password" not in candidate_body
    assert "password_hash" not in candidate_body

    employer_resp = client.post(
        "/api/auth/register",
        json={
            "email": "employer@example.com",
            "password": "EmployerPass123!",
            "role": "Employer",
        },
    )
    assert employer_resp.status_code == 201
    assert employer_resp.json()["role"] == "Employer"

    with session_factory() as db:
        stored_user = db.execute(
            select(User).where(User.email == "candidate.one@example.com")
        ).scalar_one()
        assert stored_user.password_hash != "Password123!"
        assert stored_user.password_hash.startswith("scrypt$")


def test_register_rejects_case_insensitive_duplicate_email_with_409() -> None:
    client, _ = _build_test_client()

    first = client.post(
        "/api/auth/register",
        json={
            "email": "Alice@Example.com",
            "password": "ValidPassword1",
            "role": "Candidate",
        },
    )
    assert first.status_code == 201

    duplicate = client.post(
        "/api/auth/register",
        json={
            "email": "alice@example.com",
            "password": "DifferentPassword2",
            "role": "Employer",
        },
    )
    assert duplicate.status_code == 409
    assert "detail" in duplicate.json()


@pytest.mark.parametrize(
    "payload",
    [
        {"email": "not-an-email", "password": "ValidPassword1", "role": "Candidate"},
        {"email": "user@localhost", "password": "ValidPassword1", "role": "Candidate"},
        {"email": "valid@example.com", "password": "short7!", "role": "Candidate"},
        {"email": "valid@example.com", "password": "        ", "role": "Candidate"},
        {"email": "valid@example.com", "password": "ValidPassword1", "role": "Admin"},
        {"email": "valid@example.com", "password": "ValidPassword1", "role": "candidate"},
        {"email": "valid@example.com", "password": "ValidPassword1"},
    ],
)
def test_register_rejects_invalid_input_with_422(payload: dict[str, str]) -> None:
    client, _ = _build_test_client()
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 422


def test_login_and_me_workflow_with_case_insensitive_email_and_client_side_logout() -> None:
    client, _ = _build_test_client()

    reg = client.post(
        "/api/auth/register",
        json={
            "email": "Jane.Doe@Example.com",
            "password": "StrongPassword99",
            "role": "Candidate",
        },
    )
    assert reg.status_code == 201
    registered_id = reg.json()["id"]

    login_resp = client.post(
        "/api/auth/login",
        json={
            "email": "JANE.DOE@example.com",
            "password": "StrongPassword99",
        },
    )
    assert login_resp.status_code == 200
    login_body = login_resp.json()
    assert login_body["token_type"] == "bearer"
    assert isinstance(login_body["access_token"], str)
    assert len(login_body["access_token"].split(".")) == 3
    assert login_body["expires_in"] == 3600
    assert login_body["user"]["id"] == registered_id
    assert login_body["user"]["email"] == "jane.doe@example.com"
    assert login_body["user"]["role"] == "Candidate"
    assert "password_hash" not in login_body["user"]

    token = login_body["access_token"]
    me_resp = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 200
    me_body = me_resp.json()
    assert me_body["id"] == registered_id
    assert me_body["email"] == "jane.doe@example.com"
    assert me_body["role"] == "Candidate"
    assert "password" not in me_body
    assert "password_hash" not in me_body

    # Logout is client-side only: a previously issued token stays valid until expiration.
    me_again = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_again.status_code == 200


def test_login_rejects_invalid_credentials_with_401_and_invalid_payload_with_422() -> None:
    client, _ = _build_test_client()

    client.post(
        "/api/auth/register",
        json={
            "email": "member@example.com",
            "password": "CorrectPassword1",
            "role": "Employer",
        },
    )

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "member@example.com", "password": "wrong"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.headers.get("www-authenticate") == "Bearer"

    unknown_email = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "CorrectPassword1"},
    )
    assert unknown_email.status_code == 401
    assert unknown_email.json()["detail"] == wrong_pw.json()["detail"]

    invalid_payload = client.post(
        "/api/auth/login",
        json={"email": "bad-email", "password": ""},
    )
    assert invalid_payload.status_code == 422


def test_me_rejects_missing_malformed_wrong_secret_and_expired_tokens_with_401() -> None:
    client, _ = _build_test_client()

    reg = client.post(
        "/api/auth/register",
        json={
            "email": "user@example.com",
            "password": "ValidPassword1",
            "role": "Candidate",
        },
    )
    user_id = reg.json()["id"]

    assert client.get("/api/auth/me").status_code == 401
    assert (
        client.get("/api/auth/me", headers={"Authorization": "Basic abc123"}).status_code == 401
    )
    assert (
        client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-token"}).status_code
        == 401
    )

    expired_token, _ = create_access_token(
        user_id=user_id,
        role="Candidate",
        secret_key=TEST_SECRET_KEY,
        expires_minutes=1,
        now=datetime.now(UTC) - timedelta(minutes=5),
    )
    assert (
        client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {expired_token}"},
        ).status_code
        == 401
    )

    wrong_secret_token, _ = create_access_token(
        user_id=user_id,
        role="Candidate",
        secret_key="other-secret",
        expires_minutes=60,
    )
    assert (
        client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {wrong_secret_token}"},
        ).status_code
        == 401
    )


def test_role_based_authorization_and_ownership_checks() -> None:
    client, _ = _build_test_client()

    client.post(
        "/api/auth/register",
        json={
            "email": "cand@example.com",
            "password": "ValidPassword1",
            "role": "Candidate",
        },
    )
    client.post(
        "/api/auth/register",
        json={
            "email": "emp@example.com",
            "password": "ValidPassword1",
            "role": "Employer",
        },
    )

    cand_token = client.post(
        "/api/auth/login",
        json={"email": "cand@example.com", "password": "ValidPassword1"},
    ).json()["access_token"]
    emp_token = client.post(
        "/api/auth/login",
        json={"email": "emp@example.com", "password": "ValidPassword1"},
    ).json()["access_token"]

    # Unauthenticated access -> 401
    assert client.get("/api/_test/employer-only").status_code == 401
    assert client.get("/api/_test/candidate-only").status_code == 401

    # Candidate cannot access employer-only operations -> 403
    assert (
        client.get(
            "/api/_test/employer-only",
            headers={"Authorization": f"Bearer {cand_token}"},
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

    # Employer cannot access candidate-only operations -> 403
    assert (
        client.get(
            "/api/_test/candidate-only",
            headers={"Authorization": f"Bearer {emp_token}"},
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

    # Ownership check helper
    AuthService.ensure_owner(actor_id=10, owner_id=10)
    with pytest.raises(InsufficientPermissionsError):
        AuthService.ensure_owner(actor_id=10, owner_id=11)
