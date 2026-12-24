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
