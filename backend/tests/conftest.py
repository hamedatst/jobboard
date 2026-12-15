"""Shared fixtures for backend tests."""

from collections.abc import Callable, Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies import (
    get_application_service,
    get_auth_service,
    get_health_service,
    get_job_service,
)
from app.core.config import Settings
from app.domain.enums import UserRole
from app.main import create_app
from app.services.application_service import ApplicationService
from app.services.auth_service import AuthService
from app.services.health_service import HealthService
from app.services.job_service import JobService
from tests.support import (
    DEFAULT_PASSWORD,
    TEST_JWT_SECRET,
    UNREACHABLE_DATABASE_URL,
    FakeDatabaseAvailability,
    InMemoryApplicationStore,
    InMemoryJobStore,
    InMemoryUserStore,
    LogIn,
    RecordingTransaction,
    RegisterUser,
    fast_password_hasher,
)


@pytest.fixture
def unreachable_settings() -> Settings:
    return Settings(
        _env_file=None,
        database_url=UNREACHABLE_DATABASE_URL,
        database_connect_timeout_seconds=1,
        jwt_secret_key=TEST_JWT_SECRET,
    )


@pytest.fixture
def app(unreachable_settings: Settings) -> FastAPI:
    return create_app(unreachable_settings, password_hasher=fast_password_hasher())


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def use_database_availability(
    app: FastAPI,
) -> Iterator[Callable[[bool], FakeDatabaseAvailability]]:
    """Replace the real database check with a controllable fake."""

    def install(available: bool) -> FakeDatabaseAvailability:
        fake = FakeDatabaseAvailability(available)
        app.dependency_overrides[get_health_service] = lambda: HealthService(fake)
        return fake

    yield install
    app.dependency_overrides.clear()


@pytest.fixture
def user_store(app: FastAPI) -> Iterator[InMemoryUserStore]:
    """Serve accounts from memory instead of PostgreSQL for API tests."""
    store = InMemoryUserStore()
    service = AuthService(
        store,
        RecordingTransaction(),
        app.state.password_hasher,
        app.state.token_codec,
    )
    app.dependency_overrides[get_auth_service] = lambda: service
    yield store
    app.dependency_overrides.clear()


@pytest.fixture
def register_user(client: TestClient, user_store: InMemoryUserStore) -> RegisterUser:
    """Register an account through the API and return the response body."""

    def register(
        email: str = "candidate@example.com",
        password: str = DEFAULT_PASSWORD,
        role: UserRole = UserRole.CANDIDATE,
    ) -> dict[str, object]:
        response = client.post(
            "/api/auth/register",
            json={"email": email, "password": password, "role": role.value},
        )
        assert response.status_code == 201, response.text
        body: dict[str, object] = response.json()
        return body

    return register


@pytest.fixture
def log_in(client: TestClient, user_store: InMemoryUserStore) -> LogIn:
    """Log in through the API and return the access token."""

    def authenticate(email: str, password: str = DEFAULT_PASSWORD) -> str:
        response = client.post("/api/auth/login", json={"email": email, "password": password})
        assert response.status_code == 200, response.text
        token: str = response.json()["access_token"]
        return token

    return authenticate


@pytest.fixture
def job_store(app: FastAPI, user_store: InMemoryUserStore) -> InMemoryJobStore:
    """Serve jobs from memory (accounts too, via ``user_store``) for API tests."""
    store = InMemoryJobStore()
    service = JobService(store, RecordingTransaction())
    app.dependency_overrides[get_job_service] = lambda: service
    return store


@pytest.fixture
def application_store(
    app: FastAPI, job_store: InMemoryJobStore, user_store: InMemoryUserStore
) -> InMemoryApplicationStore:
    """Serve applications from memory, joined with the in-memory jobs and accounts."""
    store = InMemoryApplicationStore(job_store, user_store)
    service = ApplicationService(store, job_store, RecordingTransaction())
    app.dependency_overrides[get_application_service] = lambda: service
    return store
