"""Access-control matrix: every endpoint, requested by every kind of user.

Actors: a guest (no token), the candidate who applied, another candidate, the employer who owns
the job, and another employer. The fixture creates a published job owned by ``owner``, a closed
job owned by ``owner``, and an application from ``candidate`` to the published job.
"""

import re
from dataclasses import dataclass
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.domain.enums import UserRole
from tests.support import InMemoryApplicationStore, LogIn, RegisterUser, api_endpoints

JOB = {
    "title": "Backend Engineer",
    "company_name": "Acme Corp",
    "description": "Build and maintain the services behind our recruitment platform.",
    "location": "Ferrara",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}
COVER_LETTER = {"cover_letter": "I have five years of experience with Python and PostgreSQL."}
ACTORS = ("guest", "candidate", "other_candidate", "owner", "other_employer")


def expect(
    guest: int, candidate: int, other_candidate: int, owner: int, other_employer: int
) -> dict[str, int]:
    statuses = (guest, candidate, other_candidate, owner, other_employer)
    return dict(zip(ACTORS, statuses, strict=True))


# (method, path, body, expected status for: guest, candidate, other candidate, owner, other
# employer). The candidate has already applied for {job}; {closed_job} is closed; {missing}
# exists nowhere. The role is checked before existence, so the wrong role cannot probe ids.
RULES: list[tuple[str, str, dict[str, Any] | None, dict[str, int]]] = [
    ("GET", "/api/auth/me", None, expect(401, 200, 200, 200, 200)),
    ("GET", "/api/jobs", None, expect(200, 200, 200, 200, 200)),
    ("GET", "/api/jobs/{job}", None, expect(200, 200, 200, 200, 200)),
    ("GET", "/api/jobs/{closed_job}", None, expect(404, 404, 404, 200, 404)),
    ("GET", "/api/jobs/{missing}", None, expect(404, 404, 404, 404, 404)),
    ("POST", "/api/jobs", JOB, expect(401, 403, 403, 201, 201)),
    ("PATCH", "/api/jobs/{job}", {"location": "Bologna"}, expect(401, 403, 403, 200, 403)),
    ("PATCH", "/api/jobs/{missing}", {"location": "Bologna"}, expect(401, 403, 403, 404, 404)),
    ("GET", "/api/employer/jobs", None, expect(401, 403, 403, 200, 200)),
    ("POST", "/api/jobs/{job}/applications", COVER_LETTER, expect(401, 409, 201, 403, 403)),
    ("POST", "/api/jobs/{closed_job}/applications", COVER_LETTER, expect(401, 409, 409, 403, 403)),
    ("POST", "/api/jobs/{missing}/applications", COVER_LETTER, expect(401, 404, 404, 403, 403)),
    ("GET", "/api/me/applications", None, expect(401, 200, 200, 403, 403)),
    ("GET", "/api/jobs/{job}/applications", None, expect(401, 403, 403, 200, 403)),
    ("GET", "/api/jobs/{missing}/applications", None, expect(401, 403, 403, 404, 404)),
    (
        "PATCH",
        "/api/applications/{application}/status",
        {"status": "Reviewed"},
        expect(401, 403, 403, 200, 403),
    ),
    (
        "PATCH",
        "/api/applications/{missing}/status",
        {"status": "Reviewed"},
        expect(401, 403, 403, 404, 404),
    ),
]
PUBLIC_WITHOUT_ACCOUNT = {
    ("POST", "/api/auth/register"),
    ("POST", "/api/auth/login"),
    ("GET", "/api/health"),
}
CASES = [
    pytest.param(method, path, body, actor, status, id=f"{method} {path} as {actor} -> {status}")
    for method, path, body, expectations in RULES
    for actor, status in expectations.items()
]


@dataclass(frozen=True, slots=True)
class World:
    headers: dict[str, dict[str, str]]
    ids: dict[str, int]


@pytest.fixture
def world(
    client: TestClient,
    register_user: RegisterUser,
    log_in: LogIn,
    application_store: InMemoryApplicationStore,
) -> World:
    roles = {
        "candidate": UserRole.CANDIDATE,
        "other_candidate": UserRole.CANDIDATE,
        "owner": UserRole.EMPLOYER,
        "other_employer": UserRole.EMPLOYER,
    }
    headers: dict[str, dict[str, str]] = {"guest": {}}
    for actor, role in roles.items():
        register_user(f"{actor}@example.com", role=role)
        headers[actor] = {"Authorization": f"Bearer {log_in(f'{actor}@example.com')}"}
    job = client.post("/api/jobs", json=JOB, headers=headers["owner"]).json()
    closed = client.post("/api/jobs", json=JOB, headers=headers["owner"]).json()
    client.patch(f"/api/jobs/{closed['id']}", json={"status": "Closed"}, headers=headers["owner"])
    application = client.post(
        f"/api/jobs/{job['id']}/applications", json=COVER_LETTER, headers=headers["candidate"]
    ).json()
    return World(
        headers=headers,
        ids={
            "job": job["id"],
            "closed_job": closed["id"],
            "application": application["id"],
            "missing": 999_999,
        },
    )


@pytest.mark.parametrize(("method", "path", "body", "actor", "expected"), CASES)
def test_access_rule(
    client: TestClient,
    world: World,
    method: str,
    path: str,
    body: dict[str, Any] | None,
    actor: str,
    expected: int,
) -> None:
    response = client.request(
        method, path.format(**world.ids), json=body, headers=world.headers[actor]
    )

    assert response.status_code == expected, response.text


def test_candidates_only_ever_see_their_own_applications(client: TestClient, world: World) -> None:
    own = client.get("/api/me/applications", headers=world.headers["candidate"]).json()
    other = client.get("/api/me/applications", headers=world.headers["other_candidate"]).json()

    assert [item["id"] for item in own["items"]] == [world.ids["application"]]
    assert other == {"items": [], "page": 1, "page_size": 10, "total": 0}


def test_refused_changes_leave_the_data_unchanged(client: TestClient, world: World) -> None:
    job_path = f"/api/jobs/{world.ids['job']}"
    status_path = f"/api/applications/{world.ids['application']}/status"
    job_before = client.get(job_path).json()

    for actor in ("guest", "candidate", "other_employer"):
        client.patch(job_path, json={"status": "Closed"}, headers=world.headers[actor])
        client.patch(status_path, json={"status": "Rejected"}, headers=world.headers[actor])

    assert client.get(job_path).json() == job_before
    mine = client.get("/api/me/applications", headers=world.headers["candidate"]).json()
    assert mine["items"][0]["status"] == "Submitted"


def test_every_endpoint_has_access_rules(app: FastAPI) -> None:
    def normalised(path: str) -> str:
        return re.sub(r"\{[^}]+\}", "{id}", path)

    endpoints = api_endpoints(app)
    covered = {(method, normalised(path)) for method, path, _body, _rules in RULES}

    assert endpoints - PUBLIC_WITHOUT_ACCOUNT == covered
