"""PostgreSQL integration tests for accounts: repository, constraints, and API flows."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import User
from app.domain.enums import UserRole
from app.domain.errors import EmailAlreadyRegisteredError
from app.main import create_app
from app.repositories.user_repository import UserRepository
from tests.support import fast_password_hasher

pytestmark = pytest.mark.integration

PASSWORD = "correct horse battery"


@pytest.fixture
def client(
    migrated_engine: Engine, db_session: Session, integration_settings: Settings
) -> Iterator[TestClient]:
    """API client on the migrated test database; ``db_session`` truncates afterwards."""
    app = create_app(integration_settings, password_hasher=fast_password_hasher())
    with TestClient(app) as test_client:
        yield test_client


def _register(client: TestClient, email: str, role: str = "Candidate") -> dict[str, object]:
    response = client.post(
        "/api/auth/register", json={"email": email, "password": PASSWORD, "role": role}
    )
    assert response.status_code == 201, response.text
    body: dict[str, object] = response.json()
    return body


def test_repository_finds_accounts_ignoring_case(db_session: Session) -> None:
    users = UserRepository(db_session)
    created = users.add(email="Ada@Example.com", password_hash="hash", role=UserRole.EMPLOYER)
    db_session.commit()

    assert users.get_by_email("ada@example.COM") == created
    assert users.get_by_id(created.id) == created
    assert users.get_by_email("someone-else@example.com") is None


def test_repository_translates_the_unique_index_violation(db_session: Session) -> None:
    users = UserRepository(db_session)
    users.add(email="ada@example.com", password_hash="hash", role=UserRole.CANDIDATE)

    with pytest.raises(EmailAlreadyRegisteredError):
        users.add(email="ADA@example.com", password_hash="hash", role=UserRole.CANDIDATE)

    # Only the savepoint was rolled back: the first account can still be committed.
    db_session.commit()
    assert db_session.scalars(select(User.email)).all() == ["ada@example.com"]


def test_registration_login_and_current_user_against_postgresql(
    client: TestClient, db_session: Session
) -> None:
    created = _register(client, "Employer@Example.com", role="Employer")

    login = client.post(
        "/api/auth/login", json={"email": "employer@example.com", "password": PASSWORD}
    )
    assert login.status_code == 200
    me = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {login.json()['access_token']}"}
    )

    assert me.status_code == 200
    assert (
        me.json()
        == created
        == {
            "id": created["id"],
            "email": "Employer@Example.com",
            "role": "Employer",
        }
    )
    stored_hash = db_session.scalars(select(User.password_hash)).one()
    assert stored_hash.startswith("$argon2id$")
    assert PASSWORD not in stored_hash


def test_duplicate_registration_ignoring_case_returns_409(client: TestClient) -> None:
    _register(client, "candidate@example.com")

    response = client.post(
        "/api/auth/register",
        json={"email": "CANDIDATE@example.com", "password": PASSWORD, "role": "Employer"},
    )

    assert response.status_code == 409


def test_wrong_password_is_rejected(client: TestClient) -> None:
    _register(client, "candidate@example.com")

    response = client.post(
        "/api/auth/login", json={"email": "candidate@example.com", "password": "wrong password"}
    )

    assert response.status_code == 401


def test_accounts_and_tokens_survive_an_application_restart(
    client: TestClient, integration_settings: Settings
) -> None:
    _register(client, "candidate@example.com")
    token = client.post(
        "/api/auth/login", json={"email": "candidate@example.com", "password": PASSWORD}
    ).json()["access_token"]

    restarted = create_app(integration_settings, password_hasher=fast_password_hasher())
    with TestClient(restarted) as restarted_client:
        me = restarted_client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        login = restarted_client.post(
            "/api/auth/login", json={"email": "candidate@example.com", "password": PASSWORD}
        )

    assert me.status_code == 200
    assert login.status_code == 200
