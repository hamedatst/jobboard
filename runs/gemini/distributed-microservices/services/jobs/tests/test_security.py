from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import uuid4

import jwt
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.api.dependencies import require_employer
from app.core.config import JobsSettings
from app.core.security import TOKEN_ISSUER, AuthenticatedUser
from app.main import create_app

TEST_SECRET = "test-only-jwt-secret-value-at-least-32-chars"


def _make_token(
    *,
    role: str = "Employer",
    secret: str = TEST_SECRET,
    issuer: str = TOKEN_ISSUER,
    expires_delta: timedelta = timedelta(minutes=30),
) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(uuid4()),
            "email": "user@example.com",
            "role": role,
            "iss": issuer,
            "iat": int(now.timestamp()),
            "exp": int((now + expires_delta).timestamp()),
        },
        secret,
        algorithm="HS256",
    )


def _create_app_with_protected_route():
    settings = JobsSettings(
        database_url="sqlite+pysqlite:///:memory:",
        broker_url="amqp://guest:guest@broker:5672/%2F",
        jwt_secret=TEST_SECRET,
        enable_outbox_relay=False,
    )
    engine = create_engine("sqlite+pysqlite:///:memory:")
    app = create_app(settings=settings, engine=engine)

    @app.get("/_test/employer-only")
    def employer_only(
        user: Annotated[AuthenticatedUser, Depends(require_employer)],
    ) -> dict[str, str]:
        return {"user_id": str(user.user_id), "role": user.role}

    return app, engine


def test_local_jwt_validation_allows_employer_and_blocks_candidate() -> None:
    app, engine = _create_app_with_protected_route()
    employer_token = _make_token(role="Employer")
    candidate_token = _make_token(role="Candidate")

    with TestClient(app) as client:
        ok = client.get(
            "/_test/employer-only",
            headers={"Authorization": f"Bearer {employer_token}"},
        )
        forbidden = client.get(
            "/_test/employer-only",
            headers={"Authorization": f"Bearer {candidate_token}"},
        )

    assert ok.status_code == 200
    assert ok.json()["role"] == "Employer"
    assert forbidden.status_code == 403
    engine.dispose()


def test_local_jwt_validation_rejects_missing_tampered_wrong_issuer_and_expired_tokens() -> None:
    app, engine = _create_app_with_protected_route()
    tampered = _make_token(secret="another-secret-value-that-does-not-match")
    wrong_issuer = _make_token(issuer="other-service")
    expired = _make_token(expires_delta=timedelta(minutes=-5))

    with TestClient(app) as client:
        assert client.get("/_test/employer-only").status_code == 401
        assert (
            client.get(
                "/_test/employer-only",
                headers={"Authorization": f"Bearer {tampered}"},
            ).status_code
            == 401
        )
        assert (
            client.get(
                "/_test/employer-only",
                headers={"Authorization": f"Bearer {wrong_issuer}"},
            ).status_code
            == 401
        )
        assert (
            client.get(
                "/_test/employer-only",
                headers={"Authorization": f"Bearer {expired}"},
            ).status_code
            == 401
        )

    engine.dispose()
