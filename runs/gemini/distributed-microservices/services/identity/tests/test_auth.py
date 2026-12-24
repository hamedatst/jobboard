from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import IdentitySettings
from app.core.security import TokenService
from app.db.base import Base
from app.db.models import User
from app.main import create_app


def _test_settings(expire_minutes: int = 60) -> IdentitySettings:
    return IdentitySettings(
        database_url="sqlite+pysqlite:///:memory:",
        broker_url="amqp://guest:guest@broker:5672/%2F",
        jwt_secret="test-only-jwt-secret-value-at-least-32-chars",
        jwt_expire_minutes=expire_minutes,
    )


def _create_test_engine():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    return engine


def test_register_candidate_and_employer_hashes_password_and_omits_secrets() -> None:
    engine = _create_test_engine()
    app = create_app(settings=_test_settings(), engine=engine)

    with TestClient(app) as client:
        candidate_resp = client.post(
            "/api/auth/register",
            json={
                "email": "Candidate@Example.com",
                "password": "securepassword123",
                "role": "Candidate",
            },
        )
        employer_resp = client.post(
            "/api/auth/register",
            json={
                "email": "employer@example.com",
                "password": "anotherpassword456",
                "role": "Employer",
            },
        )

    assert candidate_resp.status_code == 201
    candidate_body = candidate_resp.json()
    assert candidate_body["email"] == "candidate@example.com"
    assert candidate_body["role"] == "Candidate"
    assert "id" in candidate_body
    assert "created_at" in candidate_body
    assert candidate_body["created_at"].endswith(("Z", "+00:00"))
    assert "password" not in candidate_body
    assert "password_hash" not in candidate_body

    assert employer_resp.status_code == 201
    assert employer_resp.json()["role"] == "Employer"

    # Verify password is stored hashed in DB and never plaintext
    session_factory = sessionmaker(bind=engine)
    with session_factory() as session:
        stored = session.scalar(select(User).where(User.email == "candidate@example.com"))
        assert stored is not None
        assert stored.password_hash != "securepassword123"
        assert stored.password_hash.startswith("$argon2id$")

    engine.dispose()


def test_register_rejects_case_insensitive_duplicate_email_with_409() -> None:
    engine = _create_test_engine()
    app = create_app(settings=_test_settings(), engine=engine)

    with TestClient(app) as client:
        first = client.post(
            "/api/auth/register",
            json={
                "email": "alice@example.com",
                "password": "password123",
                "role": "Candidate",
            },
        )
        duplicate = client.post(
            "/api/auth/register",
            json={
                "email": "ALICE@Example.COM",
                "password": "differentpassword",
                "role": "Employer",
            },
        )

    assert first.status_code == 201
    assert duplicate.status_code == 409
    engine.dispose()


@pytest.mark.parametrize(
    "payload",
    [
        {"email": "not-an-email", "password": "password123", "role": "Candidate"},
        {"email": "short@example.com", "password": "1234567", "role": "Candidate"},
        {"email": "badrole@example.com", "password": "password123", "role": "Admin"},
        {"email": "missing@example.com", "password": "password123"},
    ],
)
def test_register_rejects_invalid_input_with_422(payload: dict) -> None:
    engine = _create_test_engine()
    app = create_app(settings=_test_settings(), engine=engine)

    with TestClient(app) as client:
        response = client.post("/api/auth/register", json=payload)

    assert response.status_code == 422
    engine.dispose()


def test_rfc2606_test_domain_accounts_register_duplicate_login_and_me() -> None:
    """Regression test for M2-01, M2-02, M2-03, M2-06, M2-07 with .test domains."""
    engine = _create_test_engine()
    app = create_app(settings=_test_settings(), engine=engine)

    with TestClient(app) as client:
        candidate_reg = client.post(
            "/api/auth/register",
            json={
                "email": "candidate@example.test",
                "password": "password123",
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
                "password": "password123",
                "role": "Employer",
            },
        )
        assert employer_reg.status_code == 201
        assert employer_reg.json()["email"] == "owner@example.test"
        assert employer_reg.json()["role"] == "Employer"

        duplicate_reg = client.post(
            "/api/auth/register",
            json={
                "email": "CANDIDATE@EXAMPLE.TEST",
                "password": "password123",
                "role": "Candidate",
            },
        )
        assert duplicate_reg.status_code == 409

        valid_login = client.post(
            "/api/auth/login",
            json={"email": "candidate@example.test", "password": "password123"},
        )
        assert valid_login.status_code == 200
        token = valid_login.json()["access_token"]
        assert token

        invalid_login = client.post(
            "/api/auth/login",
            json={"email": "candidate@example.test", "password": "wrongpassword"},
        )
        assert invalid_login.status_code == 401

        me_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert me_resp.status_code == 200
        assert me_resp.json()["email"] == "candidate@example.test"
        assert me_resp.json()["role"] == "Candidate"
        assert "password_hash" not in me_resp.json()

    engine.dispose()


def test_login_and_me_lifecycle_including_case_insensitive_email() -> None:
    engine = _create_test_engine()
    app = create_app(settings=_test_settings(), engine=engine)

    with TestClient(app) as client:
        reg = client.post(
            "/api/auth/register",
            json={
                "email": "bob@example.com",
                "password": "strongpassword!",
                "role": "Employer",
            },
        )
        assert reg.status_code == 201

        login_resp = client.post(
            "/api/auth/login",
            json={
                "email": "BOB@Example.com",
                "password": "strongpassword!",
            },
        )
        assert login_resp.status_code == 200
        login_data = login_resp.json()
        assert login_data["token_type"] == "bearer"
        assert isinstance(login_data["access_token"], str)
        assert login_data["expires_in"] == 3600
        assert login_data["user"]["email"] == "bob@example.com"
        assert login_data["user"]["role"] == "Employer"
        assert "password_hash" not in login_data["user"]

        me_resp = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {login_data['access_token']}"},
        )
        assert me_resp.status_code == 200
        me_data = me_resp.json()
        assert me_data["id"] == reg.json()["id"]
        assert me_data["email"] == "bob@example.com"
        assert me_data["role"] == "Employer"
        assert "password_hash" not in me_data

        # Logout is client-side only: previously issued token stays valid until expiry
        me_again = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {login_data['access_token']}"},
        )
        assert me_again.status_code == 200

    engine.dispose()


def test_login_rejects_invalid_credentials_with_401() -> None:
    engine = _create_test_engine()
    app = create_app(settings=_test_settings(), engine=engine)

    with TestClient(app) as client:
        client.post(
            "/api/auth/register",
            json={
                "email": "user@example.com",
                "password": "correctpassword",
                "role": "Candidate",
            },
        )

        wrong_pw = client.post(
            "/api/auth/login",
            json={"email": "user@example.com", "password": "wrongpassword"},
        )
        unknown_email = client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "correctpassword"},
        )

    assert wrong_pw.status_code == 401
    assert unknown_email.status_code == 401
    assert wrong_pw.json()["detail"] == unknown_email.json()["detail"]
    engine.dispose()


def test_me_rejects_missing_malformed_tampered_and_expired_tokens_with_401() -> None:
    engine = _create_test_engine()
    settings = _test_settings()
    app = create_app(settings=settings, engine=engine)

    with TestClient(app) as client:
        reg = client.post(
            "/api/auth/register",
            json={
                "email": "carol@example.com",
                "password": "password1234",
                "role": "Candidate",
            },
        )
        user_id = UUID(reg.json()["id"])

        assert client.get("/api/auth/me").status_code == 401
        assert client.get("/api/auth/me", headers={"Authorization": "Basic abc"}).status_code == 401
        assert (
            client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code
            == 401
        )

        # Signed with wrong secret
        wrong_secret_service = TokenService(secret="different-secret-that-must-fail-validation")
        tampered_token, _ = wrong_secret_service.create_access_token(
            user_id=user_id,
            email="carol@example.com",
            role="Candidate",
        )
        assert (
            client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {tampered_token}"},
            ).status_code
            == 401
        )

        # Expired token
        real_token_service = TokenService(secret=settings.jwt_secret, expire_minutes=5)
        expired_token, _ = real_token_service.create_access_token(
            user_id=user_id,
            email="carol@example.com",
            role="Candidate",
            now=datetime.now(UTC) - timedelta(minutes=10),
        )
        assert (
            client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {expired_token}"},
            ).status_code
            == 401
        )

    engine.dispose()
