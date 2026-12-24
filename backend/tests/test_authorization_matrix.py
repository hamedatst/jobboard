"""Authorization of every endpoint for every kind of caller (SRS "Security").

Each test sends the same request as each caller and compares the status codes
with the expected row of the matrix. Callers that change data come last, so
the earlier requests see the same state. Error bodies are covered by the
module tests; these tests check that no endpoint is missing a rule.
"""

from dataclasses import dataclass
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.support import Accounts, ApplicationDesk, JobBoard, application_payload, job_payload

CALLERS = (
    "anonymous",
    "invalid token",
    "applicant",
    "other candidate",
    "other employer",
    "owner",
)


@dataclass
class World:
    """Two candidates and two employers; ``owner`` has a published and a closed job."""

    client: TestClient
    headers: dict[str, dict[str, str]]
    job: dict[str, Any]
    closed_job: dict[str, Any]
    application: dict[str, Any]

    def statuses(self, method: str, url: str, body: Any = None) -> dict[str, int]:
        """The status code of ``method url`` for each caller, in ``CALLERS`` order."""
        return {
            caller: self.client.request(
                method, url, json=body, headers=self.headers[caller]
            ).status_code
            for caller in CALLERS
        }

    def body(self, caller: str, url: str) -> Any:
        return self.client.get(url, headers=self.headers[caller]).json()


@pytest.fixture
def world(
    client: TestClient,
    accounts: Accounts,
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> World:
    headers = {
        "anonymous": {},
        "invalid token": {"Authorization": "Bearer not-a-valid-token"},
        "applicant": accounts.auth_headers("applicant@example.com"),
        "other candidate": accounts.auth_headers("other-candidate@example.com"),
        "other employer": accounts.auth_headers("other-employer@example.com", role="Employer"),
        "owner": accounts.auth_headers("owner@example.com", role="Employer"),
    }
    job = job_board.create(headers["owner"])
    closed_job = job_board.create(headers["owner"], title="Closed role")
    job_board.close(headers["owner"], closed_job["id"])
    application = application_desk.submit(headers["applicant"], job["id"])
    return World(client, headers, job, closed_job, application)


def expected(*codes: int) -> dict[str, int]:
    return dict(zip(CALLERS, codes, strict=True))


def test_current_user_requires_a_valid_token(world: World) -> None:
    assert world.statuses("GET", "/api/auth/me") == expected(401, 401, 200, 200, 200, 200)
    assert world.body("applicant", "/api/auth/me")["email"] == "applicant@example.com"
    assert world.body("owner", "/api/auth/me")["email"] == "owner@example.com"


def test_job_search_is_public(world: World) -> None:
    """Search does not use the caller's identity, so the header is not evaluated."""
    assert world.statuses("GET", "/api/jobs") == expected(200, 200, 200, 200, 200, 200)
    for caller in CALLERS:
        assert [job["id"] for job in world.body(caller, "/api/jobs")["items"]] == [world.job["id"]]


def test_published_job_details_are_public(world: World) -> None:
    url = f"/api/jobs/{world.job['id']}"

    # A token that is sent must be valid, because it decides who may see closed jobs.
    assert world.statuses("GET", url) == expected(200, 401, 200, 200, 200, 200)


def test_closed_job_details_are_visible_only_to_the_owner(world: World) -> None:
    url = f"/api/jobs/{world.closed_job['id']}"

    assert world.statuses("GET", url) == expected(404, 401, 404, 404, 404, 200)


def test_only_employers_can_create_jobs(world: World) -> None:
    statuses = world.statuses("POST", "/api/jobs", job_payload(title="New role"))

    assert statuses == expected(401, 401, 403, 403, 201, 201)


def test_only_the_owner_can_update_a_job(world: World) -> None:
    url = f"/api/jobs/{world.job['id']}"

    assert world.statuses("PATCH", url, {"title": "Renamed"}) == expected(
        401, 401, 403, 403, 403, 200
    )
    assert world.statuses("PATCH", url, {"status": "Closed"}) == expected(
        401, 401, 403, 403, 403, 200
    )


def test_only_the_owner_can_reopen_a_closed_job(world: World) -> None:
    url = f"/api/jobs/{world.closed_job['id']}"

    assert world.statuses("PATCH", url, {"status": "Published"}) == expected(
        401, 401, 403, 403, 403, 200
    )


def test_employers_list_only_their_own_jobs(world: World) -> None:
    url = "/api/employer/jobs"

    assert world.statuses("GET", url) == expected(401, 401, 403, 403, 200, 200)
    assert world.body("other employer", url)["total"] == 0
    assert world.body("owner", url)["total"] == 2


def test_only_candidates_can_apply(world: World) -> None:
    url = f"/api/jobs/{world.job['id']}/applications"

    # The applicant has already applied (409); the other candidate applies (201).
    assert world.statuses("POST", url, application_payload()) == expected(
        401, 401, 409, 201, 403, 403
    )


def test_nobody_can_apply_for_a_closed_job(world: World) -> None:
    url = f"/api/jobs/{world.closed_job['id']}/applications"

    assert world.statuses("POST", url, application_payload()) == expected(
        401, 401, 409, 409, 403, 403
    )


def test_candidates_list_only_their_own_applications(world: World) -> None:
    url = "/api/me/applications"

    assert world.statuses("GET", url) == expected(401, 401, 200, 200, 403, 403)
    assert [item["id"] for item in world.body("applicant", url)["items"]] == [
        world.application["id"]
    ]
    assert world.body("other candidate", url)["total"] == 0


def test_only_the_owner_can_view_the_applicants_of_a_job(world: World) -> None:
    url = f"/api/jobs/{world.job['id']}/applications"

    assert world.statuses("GET", url) == expected(401, 401, 403, 403, 403, 200)
    assert world.body("owner", url)["total"] == 1


def test_only_the_job_owner_can_change_an_application_status(world: World) -> None:
    url = f"/api/applications/{world.application['id']}/status"

    assert world.statuses("PATCH", url, {"status": "Reviewed"}) == expected(
        401, 401, 403, 403, 403, 200
    )
    assert world.body("applicant", "/api/me/applications")["items"][0]["status"] == "Reviewed"
