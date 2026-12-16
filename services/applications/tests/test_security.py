from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import uuid4

import jwt
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.api.dependencies import require_candidate, require_employer
from app.core.config import ApplicationsSettings
from app.core.security import TOKEN_ISSUER, AuthenticatedUser
from app.main import create_app

TEST_SECRET = "test-only-jwt-secret-value-at-least-32-chars"


def _make_token(
    *,
    role: str = "Candidate",
    secret: str = TEST_SECRET,
    expires_delta: timedelta = timedelta(minutes=30),
) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(uuid4()),
            "email": "candidate@example.com",
            "role": role,
            "iss": TOKEN_ISSUER,
            "iat": int(now.timestamp()),
            "exp": int((now + expires_delta).timestamp()),
        },
        secret,
        algorithm="HS256",
    )


def _create_app_with_role_routes():
    settings = ApplicationsSettings(
        database_url="sqlite+pysqlite:///:memory:",
        broker_url="amqp://guest:guest@broker:5672/%2F",
        jwt_secret=TEST_SECRET,
        enable_event_consumer=False,
        projection_wait_attempts=0,
    )
    engine = create_engine("sqlite+pysqlite:///:memory:")
    app = create_app(settings=settings, engine=engine)

    @app.get("/_test/candidate-only")
    def candidate_only(
        user: Annotated[AuthenticatedUser, Depends(require_candidate)],
    ) -> dict[str, str]:
        return {"email": user.email, "role": user.role}

    @app.get("/_test/employer-only")
    def employer_only(
        user: Annotated[AuthenticatedUser, Depends(require_employer)],
    ) -> dict[str, str]:
        return {"email": user.email, "role": user.role}

    return app, engine


def test_local_jwt_validation_enforces_candidate_and_employer_roles() -> None:
    app, engine = _create_app_with_role_routes()
    candidate_token = _make_token(role="Candidate")
    employer_token = _make_token(role="Employer")

    with TestClient(app) as client:
        assert (
            client.get(
                "/_test/candidate-only",
                headers={"Authorization": f"Bearer {candidate_token}"},
            ).status_code
            == 200
        )
        assert (
            client.get(
                "/_test/candidate-only",
                headers={"Authorization": f"Bearer {employer_token}"},
            ).status_code
            == 403
        )
        assert (
            client.get(
                "/_test/employer-only",
                headers={"Authorization": f"Bearer {employer_token}"},
            ).status_code
            == 200
        )
        assert (
            client.get(
                "/_test/employer-only",
                headers={"Authorization": f"Bearer {candidate_token}"},
            ).status_code
            == 403
        )

    engine.dispose()


def test_local_jwt_validation_rejects_unauthenticated_and_expired_tokens() -> None:
    app, engine = _create_app_with_role_routes()
    expired = _make_token(expires_delta=timedelta(seconds=-10))

    with TestClient(app) as client:
        assert client.get("/_test/candidate-only").status_code == 401
        assert (
            client.get(
                "/_test/candidate-only",
                headers={"Authorization": f"Bearer {expired}"},
            ).status_code
            == 401
        )

    engine.dispose()
