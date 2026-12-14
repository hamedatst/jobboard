"""Unit tests for AuthService registration, authentication, and authorization."""

import pytest

from app.core.security import create_access_token, hash_password
from app.db.models import User, UserRole
from app.services.auth_service import AuthService
from app.services.exceptions import (
    AuthenticationError,
    AuthorizationError,
    DuplicateEmailError,
    InvalidCredentialsError,
)

SECRET = "unit-test-auth-service-secret-32-chars"


class _InMemoryUserRepository:
    def __init__(self) -> None:
        self._users: dict[int, User] = {}
        self._next_id = 1

    def get_by_id(self, user_id: int) -> User | None:
        return self._users.get(user_id)

    def get_by_email(self, email: str) -> User | None:
        normalized = email.strip().lower()
        for user in self._users.values():
            if user.email.lower() == normalized:
                return user
        return None

    def create_user(self, email: str, password_hash: str, role: UserRole) -> User:
        user = User(
            id=self._next_id,
            email=email.strip().lower(),
            password_hash=password_hash,
            role=role.value,
        )
        self._users[self._next_id] = user
        self._next_id += 1
        return user


def test_register_user_normalizes_email_and_rejects_case_insensitive_duplicate() -> None:
    repo = _InMemoryUserRepository()
    service = AuthService(repository=repo, jwt_secret_key=SECRET, access_token_expire_minutes=60)

    created = service.register_user("  Alice@Example.com ", "Password123", UserRole.CANDIDATE)
    assert created.email == "alice@example.com"
    assert created.password_hash != "Password123"
    assert created.role == UserRole.CANDIDATE.value

    with pytest.raises(DuplicateEmailError):
        service.register_user("ALICE@example.com", "AnotherPass123", UserRole.EMPLOYER)


def test_authenticate_user_validates_credentials() -> None:
    repo = _InMemoryUserRepository()
    repo.create_user("recruiter@acme.com", hash_password("StrongPass99"), UserRole.EMPLOYER)
    service = AuthService(repository=repo, jwt_secret_key=SECRET, access_token_expire_minutes=60)

    result = service.authenticate_user("Recruiter@Acme.com", "StrongPass99")
    assert result.token_type == "bearer"
    assert result.expires_in == 3600
    assert result.user.email == "recruiter@acme.com"

    with pytest.raises(InvalidCredentialsError):
        service.authenticate_user("recruiter@acme.com", "WrongPassword")

    with pytest.raises(InvalidCredentialsError):
        service.authenticate_user("missing@acme.com", "StrongPass99")


def test_get_current_user_and_role_enforcement() -> None:
    repo = _InMemoryUserRepository()
    candidate = repo.create_user(
        "cand@example.com", hash_password("Secret1234"), UserRole.CANDIDATE
    )
    service = AuthService(repository=repo, jwt_secret_key=SECRET, access_token_expire_minutes=60)

    token, _ = create_access_token(
        user_id=candidate.id,
        role=UserRole.CANDIDATE,
        secret_key=SECRET,
        expires_minutes=60,
    )
    resolved = service.get_current_user(token)
    assert resolved.id == candidate.id

    # Role mismatch between token and DB record is rejected
    mismatched_token, _ = create_access_token(
        user_id=candidate.id,
        role=UserRole.EMPLOYER,
        secret_key=SECRET,
        expires_minutes=60,
    )
    with pytest.raises(AuthenticationError):
        service.get_current_user(mismatched_token)

    # Deleted / missing user is rejected
    ghost_token, _ = create_access_token(
        user_id=999,
        role=UserRole.CANDIDATE,
        secret_key=SECRET,
        expires_minutes=60,
    )
    with pytest.raises(AuthenticationError):
        service.get_current_user(ghost_token)

    # RBAC checks
    assert service.ensure_role(candidate, (UserRole.CANDIDATE,)) is candidate
    with pytest.raises(AuthorizationError):
        service.ensure_role(candidate, (UserRole.EMPLOYER,))
