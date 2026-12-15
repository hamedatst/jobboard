"""Every endpoint answers 503 without details while PostgreSQL is unreachable.

The ``client`` fixture's application points at a port where nothing listens, and no test
doubles are installed, so each request goes through the real services and data access layer
and fails to connect. Recovery after the outage is covered by the evaluation scenarios.
"""

import re
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.scenarios import assert_no_sensitive_details
from tests.support import api_endpoints

JOB = {
    "title": "Backend Engineer",
    "company_name": "Acme Corp",
    "description": "Build and maintain the services behind our recruitment platform.",
    "location": "Ferrara",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}
ACCOUNT = {"email": "ada@example.com", "password": "correct horse", "role": "Candidate"}
ENDPOINTS: list[tuple[str, str, dict[str, Any] | None]] = [
    ("GET", "/api/health", None),
    ("POST", "/api/auth/register", ACCOUNT),
    ("POST", "/api/auth/login", {"email": ACCOUNT["email"], "password": ACCOUNT["password"]}),
    ("GET", "/api/auth/me", None),
    ("GET", "/api/jobs", None),
    ("GET", "/api/jobs/1", None),
    ("POST", "/api/jobs", JOB),
    ("PATCH", "/api/jobs/1", {"status": "Closed"}),
    ("GET", "/api/employer/jobs", None),
    ("POST", "/api/jobs/1/applications", {"cover_letter": "I would love to join your team."}),
    ("GET", "/api/me/applications", None),
    ("GET", "/api/jobs/1/applications", None),
    ("PATCH", "/api/applications/1/status", {"status": "Reviewed"}),
]


@pytest.mark.parametrize(
    ("method", "path", "body"), ENDPOINTS, ids=[f"{method} {path}" for method, path, _ in ENDPOINTS]
)
def test_endpoint_answers_503_while_the_database_is_unreachable(
    app: FastAPI, client: TestClient, method: str, path: str, body: dict[str, Any] | None
) -> None:
    # A correctly signed token, so protected endpoints get as far as loading the user.
    token = app.state.token_codec.issue(1).token

    response = client.request(method, path, json=body, headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 503, response.text
    assert_no_sensitive_details(response)


def test_every_endpoint_is_checked(app: FastAPI) -> None:
    def normalised(path: str) -> str:
        return re.sub(r"\{[^}]+\}|\d+", "{id}", path)

    endpoints = api_endpoints(app)

    assert endpoints == {(method, normalised(path)) for method, path, _ in ENDPOINTS}
