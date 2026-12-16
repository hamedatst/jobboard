"""Role-based authorization: the service rule and its HTTP behaviour (401 vs 403).

No M2 endpoint is restricted to one role yet; the job and application endpoints of later
milestones use ``ensure_role``. A test-only route exercises the complete chain here.
"""

import pytest
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies import CurrentUser
from app.db.models import User
from app.domain.enums import UserRole
from app.domain.errors import PermissionDeniedError
from app.services.authorization import ensure_role
from tests.support import LogIn, RegisterUser


def _user(role: UserRole) -> User:
    return User(id=1, email="someone@example.com", password_hash="hash", role=role)


def test_ensure_role_allows_listed_roles() -> None:
    ensure_role(_user(UserRole.EMPLOYER), UserRole.EMPLOYER)
    ensure_role(_user(UserRole.CANDIDATE), UserRole.EMPLOYER, UserRole.CANDIDATE)


def test_ensure_role_denies_other_roles() -> None:
    with pytest.raises(PermissionDeniedError):
        ensure_role(_user(UserRole.CANDIDATE), UserRole.EMPLOYER)


@pytest.fixture
def employer_only_client(app: FastAPI, client: TestClient) -> TestClient:
    router = APIRouter()

    @router.post("/api/test/employer-only")
    def employer_only(user: CurrentUser) -> dict[str, int]:
        ensure_role(user, UserRole.EMPLOYER)
        return {"user_id": user.id}

    app.include_router(router)
    return client


def test_protected_operation_requires_authentication(employer_only_client: TestClient) -> None:
    response = employer_only_client.post("/api/test/employer-only")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_candidate_is_forbidden_from_an_employer_only_operation(
    employer_only_client: TestClient, register_user: RegisterUser, log_in: LogIn
) -> None:
    register_user("candidate@example.com", role=UserRole.CANDIDATE)
    token = log_in("candidate@example.com")

    response = employer_only_client.post(
        "/api/test/employer-only", headers={"Authorization": f"Bearer {token}"}
    )

    assert response.status_code == 403
    assert response.json() == {"detail": "You do not have permission to perform this action."}


def test_employer_may_perform_an_employer_only_operation(
    employer_only_client: TestClient, register_user: RegisterUser, log_in: LogIn
) -> None:
    employer = register_user("employer@example.com", role=UserRole.EMPLOYER)
    token = log_in("employer@example.com")

    response = employer_only_client.post(
        "/api/test/employer-only", headers={"Authorization": f"Bearer {token}"}
    )

    assert response.status_code == 200
    assert response.json() == {"user_id": employer["id"]}
