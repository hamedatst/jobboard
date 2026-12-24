"""Constants and helpers shared by the test modules (imported as ``tests.support``)."""

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Connection

BACKEND_ROOT = Path(__file__).resolve().parents[1]
TEST_ACCESS_TOKEN_SECRET = "test-access-token-secret-0123456789abcdef"
TEST_DATABASE_PASSWORD = "test-database-password"
DEFAULT_PASSWORD = "correct-horse-battery"


def alembic_config(connection: Connection | None = None) -> Config:
    """Alembic configuration without logging setup (keeps pytest log capture intact)."""
    config = Config()
    config.set_main_option("script_location", str(BACKEND_ROOT / "migrations"))
    if connection is not None:
        config.attributes["connection"] = connection
    return config


@dataclass
class Accounts:
    """Registers and logs in users through the public API."""

    client: TestClient

    def register(
        self, email: str, password: str = DEFAULT_PASSWORD, role: str = "Candidate"
    ) -> dict[str, Any]:
        response = self.client.post(
            "/api/auth/register", json={"email": email, "password": password, "role": role}
        )
        assert response.status_code == 201, response.text
        body: dict[str, Any] = response.json()
        return body

    def login(self, email: str, password: str = DEFAULT_PASSWORD) -> str:
        response = self.client.post("/api/auth/login", json={"email": email, "password": password})
        assert response.status_code == 200, response.text
        token: str = response.json()["access_token"]
        return token

    def auth_headers(self, email: str, role: str = "Candidate") -> dict[str, str]:
        """Register a new account with ``role`` and return its bearer headers."""
        self.register(email, role=role)
        return {"Authorization": f"Bearer {self.login(email)}"}


def job_payload(**overrides: Any) -> dict[str, Any]:
    """A valid job creation body; keyword arguments replace fields."""
    body: dict[str, Any] = {
        "title": "Backend Developer",
        "company_name": "Acme Corporation",
        "description": "Build and operate the APIs behind our recruitment platform.",
        "location": "Berlin, Germany",
        "work_mode": "Hybrid",
        "employment_type": "Full-time",
    }
    body.update(overrides)
    return body


@dataclass
class JobBoard:
    """Creates and updates jobs through the public API."""

    client: TestClient

    def create(self, headers: dict[str, str], **overrides: Any) -> dict[str, Any]:
        response = self.client.post("/api/jobs", json=job_payload(**overrides), headers=headers)
        assert response.status_code == 201, response.text
        body: dict[str, Any] = response.json()
        return body

    def update(self, headers: dict[str, str], job_id: int, **changes: Any) -> dict[str, Any]:
        response = self.client.patch(f"/api/jobs/{job_id}", json=changes, headers=headers)
        assert response.status_code == 200, response.text
        body: dict[str, Any] = response.json()
        return body

    def close(self, headers: dict[str, str], job_id: int) -> dict[str, Any]:
        return self.update(headers, job_id, status="Closed")


COVER_LETTER = "I have built and operated APIs for five years and would love to join."


def application_payload(**overrides: Any) -> dict[str, Any]:
    """A valid application body; keyword arguments replace fields."""
    body: dict[str, Any] = {
        "cover_letter": COVER_LETTER,
        "resume_url": "https://example.com/cv.pdf",
    }
    body.update(overrides)
    return body


@dataclass
class ApplicationDesk:
    """Submits, lists and reviews applications through the public API."""

    client: TestClient

    def submit(self, headers: dict[str, str], job_id: int, **overrides: Any) -> dict[str, Any]:
        response = self.client.post(
            f"/api/jobs/{job_id}/applications",
            json=application_payload(**overrides),
            headers=headers,
        )
        assert response.status_code == 201, response.text
        body: dict[str, Any] = response.json()
        return body

    def set_status(
        self, headers: dict[str, str], application_id: int, status: str
    ) -> dict[str, Any]:
        response = self.client.patch(
            f"/api/applications/{application_id}/status", json={"status": status}, headers=headers
        )
        assert response.status_code == 200, response.text
        body: dict[str, Any] = response.json()
        return body

    def mine(self, headers: dict[str, str], query: str = "") -> dict[str, Any]:
        response = self.client.get(f"/api/me/applications?{query}", headers=headers)
        assert response.status_code == 200, response.text
        body: dict[str, Any] = response.json()
        return body

    def applicants(self, headers: dict[str, str], job_id: int, query: str = "") -> dict[str, Any]:
        response = self.client.get(f"/api/jobs/{job_id}/applications?{query}", headers=headers)
        assert response.status_code == 200, response.text
        body: dict[str, Any] = response.json()
        return body
