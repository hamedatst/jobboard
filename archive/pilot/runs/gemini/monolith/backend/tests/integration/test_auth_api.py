"""Integration tests for registration, login, /api/auth/me, and RBAC dependencies."""

from datetime import UTC, datetime, timedelta
from typing import cast

import jwt
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies import RequireCandidateDep, RequireEmployerDep
from app.core.config import Settings
from app.core.security import JWT_ALGORITHM
from app.db.base import Base
from app.db.models import User, UserRole
from app.main import create_app


def _register_and_login(
    client: TestClient,
    email: str,
    password: str,
    role: str,
) -> tuple[dict[str, object], str]:
    reg_res = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "role": role},
    )
    assert reg_res.status_code == 201
    login_res = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_res.status_code == 200
    return reg_res.json(), str(login_res.json()["access_token"])


def test_register_succeeds_and_excludes_password_fields(api_client: TestClient) -> None:
    response = api_client.post(
        "/api/auth/register",
        json={
            "email": "Candidate.One@Example.com",
            "password": "StrongPassword123",
            "role": "Candidate",
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert isinstance(body["id"], int)
    assert body["email"] == "candidate.one@example.com"
    assert body["role"] == "Candidate"
    assert datetime.fromisoformat(body["created_at"]).tzinfo is not None
    assert "password" not in body
    assert "password_hash" not in body


def test_register_rejects_duplicate_email_case_insensitively(api_client: TestClient) -> None:
    first = api_client.post(
        "/api/auth/register",
        json={
            "email": "Alice@Example.com",
            "password": "Password1234",
            "role": "Candidate",
        },
    )
    assert first.status_code == 201

    duplicate = api_client.post(
        "/api/auth/register",
        json={
            "email": "  alice@example.com  ",
            "password": "DifferentPassword123",
            "role": "Employer",
        },
    )
    assert duplicate.status_code == 409


def test_register_validates_email_password_and_role_and_redacts_password(
    api_client: TestClient,
) -> None:
    short_pw = api_client.post(
        "/api/auth/register",
        json={"email": "user@example.com", "password": "pw123", "role": "Candidate"},
    )
    assert short_pw.status_code == 422
    assert "pw123" not in short_pw.text
    assert "[redacted]" in short_pw.text

    blank_pw = api_client.post(
        "/api/auth/register",
        json={"email": "user@example.com", "password": "        ", "role": "Candidate"},
    )
    assert blank_pw.status_code == 422

    bad_email = api_client.post(
        "/api/auth/register",
        json={"email": "not-an-email", "password": "Password1234", "role": "Candidate"},
    )
    assert bad_email.status_code == 422

    bad_role = api_client.post(
        "/api/auth/register",
        json={"email": "user@example.com", "password": "Password1234", "role": "Admin"},
    )
    assert bad_role.status_code == 422


def test_login_and_me_workflow_with_case_insensitive_email(api_client: TestClient) -> None:
    reg_res = api_client.post(
        "/api/auth/register",
        json={
            "email": "Employer@Company.com",
            "password": "EmployerPass123",
            "role": "Employer",
        },
    )
    assert reg_res.status_code == 201

    login_res = api_client.post(
        "/api/auth/login",
        json={"email": "employer@company.com", "password": "EmployerPass123"},
    )
    assert login_res.status_code == 200
    token_body = login_res.json()
    assert token_body["token_type"] == "bearer"
    assert isinstance(token_body["access_token"], str)
    assert token_body["expires_in"] > 0
    assert token_body["user"]["email"] == "employer@company.com"
    assert token_body["user"]["role"] == "Employer"
    assert "password_hash" not in token_body["user"]

    me_res = api_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token_body['access_token']}"},
    )
    assert me_res.status_code == 200
    me_body = me_res.json()
    assert me_body["id"] == reg_res.json()["id"]
    assert me_body["email"] == "employer@company.com"
    assert me_body["role"] == "Employer"
    assert "password_hash" not in me_body


def test_login_rejects_invalid_credentials_with_401(api_client: TestClient) -> None:
    api_client.post(
        "/api/auth/register",
        json={
            "email": "user@example.com",
            "password": "CorrectPassword1",
            "role": "Candidate",
        },
    )

    wrong_pw = api_client.post(
        "/api/auth/login",
        json={"email": "user@example.com", "password": "WrongPassword1"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.headers.get("www-authenticate") == "Bearer"

    unknown_email = api_client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "CorrectPassword1"},
    )
    assert unknown_email.status_code == 401


def test_me_rejects_missing_malformed_expired_and_deleted_user_tokens(
    api_client: TestClient,
    test_settings: Settings,
) -> None:
    assert api_client.get("/api/auth/me").status_code == 401
    assert (
        api_client.get("/api/auth/me", headers={"Authorization": "Basic abc"}).status_code == 401
    )
    assert (
        api_client.get("/api/auth/me", headers={"Authorization": "Bearer invalid.jwt"}).status_code
        == 401
    )

    user_data, valid_token = _register_and_login(
        api_client, "temp@example.com", "ValidPass123", "Candidate"
    )
    assert (
        api_client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {valid_token}"}
        ).status_code
        == 200
    )

    expired_token = jwt.encode(
        {
            "sub": str(user_data["id"]),
            "role": "Candidate",
            "iat": datetime.now(UTC) - timedelta(hours=2),
            "exp": datetime.now(UTC) - timedelta(minutes=5),
        },
        test_settings.jwt_secret_key,
        algorithm=JWT_ALGORITHM,
    )
    assert (
        api_client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"}
        ).status_code
        == 401
    )

    # Removing the user causes token lookup to fail with 401
    app = cast(FastAPI, api_client.app)
    session_factory = app.state.session_factory
    with session_factory() as session:
        user_row = session.get(User, user_data["id"])
        assert user_row is not None
        session.delete(user_row)
        session.commit()

    assert (
        api_client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {valid_token}"}
        ).status_code
        == 401
    )


def test_register_and_login_support_reserved_test_domains(api_client: TestClient) -> None:
    cand_reg = api_client.post(
        "/api/auth/register",
        json={
            "email": "candidate@example.test",
            "password": "ValidPassword19Char",
            "role": "Candidate",
        },
    )
    assert cand_reg.status_code == 201
    assert cand_reg.json()["email"] == "candidate@example.test"
    assert cand_reg.json()["role"] == "Candidate"

    owner_reg = api_client.post(
        "/api/auth/register",
        json={
            "email": "Owner@Example.test",
            "password": "ValidPassword19Char",
            "role": "Employer",
        },
    )
    assert owner_reg.status_code == 201
    assert owner_reg.json()["email"] == "owner@example.test"

    cand_login = api_client.post(
        "/api/auth/login",
        json={"email": "candidate@example.test", "password": "ValidPassword19Char"},
    )
    assert cand_login.status_code == 200
    token = cand_login.json()["access_token"]

    me_res = api_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "candidate@example.test"

    # OpenAPI schema still exposes email format cleanly
    openapi = api_client.get("/openapi.json")
    assert openapi.status_code == 200


def test_role_authorization_dependencies_enforce_401_and_403(test_settings: Settings) -> None:
    app = create_app(settings=test_settings)
    Base.metadata.create_all(app.state.engine)

    # Mount ephemeral test routes on an isolated app instance to verify RBAC guards end-to-end
    probe_router = APIRouter(prefix="/api/_rbac_probe")

    @probe_router.get("/employer-only")
    def employer_only(user: RequireEmployerDep) -> dict[str, str]:
        return {"role": user.role}

    @probe_router.get("/candidate-only")
    def candidate_only(user: RequireCandidateDep) -> dict[str, str]:
        return {"role": user.role}

    app.include_router(probe_router)

    with TestClient(app) as client:
        _, cand_token = _register_and_login(
            client, "cand@example.com", "CandidatePass1", UserRole.CANDIDATE.value
        )
        _, emp_token = _register_and_login(
            client, "emp@example.com", "EmployerPass1", UserRole.EMPLOYER.value
        )

        # Unauthenticated -> 401
        assert client.get("/api/_rbac_probe/employer-only").status_code == 401
        assert client.get("/api/_rbac_probe/candidate-only").status_code == 401

        # Cross-role -> 403
        assert (
            client.get(
                "/api/_rbac_probe/employer-only",
                headers={"Authorization": f"Bearer {cand_token}"},
            ).status_code
            == 403
        )
        assert (
            client.get(
                "/api/_rbac_probe/candidate-only",
                headers={"Authorization": f"Bearer {emp_token}"},
            ).status_code
            == 403
        )

        # Authorized role -> 200
        emp_res = client.get(
            "/api/_rbac_probe/employer-only",
            headers={"Authorization": f"Bearer {emp_token}"},
        )
        assert emp_res.status_code == 200
        assert emp_res.json() == {"role": "Employer"}

        cand_res = client.get(
            "/api/_rbac_probe/candidate-only",
            headers={"Authorization": f"Bearer {cand_token}"},
        )
        assert cand_res.status_code == 200
        assert cand_res.json() == {"role": "Candidate"}
