"""The external API contract of the SRS ("API", "Shared API contract").

These tests look at the API as a whole: the set of endpoints, the fields of
the resource objects, the list format, pagination, timestamps, identifiers
and malformed request bodies. Behaviour of the individual endpoints is
tested in the module test packages.
"""

import re
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.support import Accounts, ApplicationDesk, JobBoard

SRS_ENDPOINTS = {
    ("POST", "/api/auth/register"),
    ("POST", "/api/auth/login"),
    ("GET", "/api/auth/me"),
    ("GET", "/api/jobs"),
    ("GET", "/api/jobs/{id}"),
    ("POST", "/api/jobs"),
    ("PATCH", "/api/jobs/{id}"),
    ("GET", "/api/employer/jobs"),
    ("POST", "/api/jobs/{id}/applications"),
    ("GET", "/api/me/applications"),
    ("GET", "/api/jobs/{id}/applications"),
    ("PATCH", "/api/applications/{id}/status"),
    ("GET", "/api/health"),
}
USER_FIELDS = {"id", "email", "role", "created_at"}
JOB_FIELDS = {
    "id",
    "employer_id",
    "title",
    "company_name",
    "description",
    "location",
    "work_mode",
    "employment_type",
    "status",
    "created_at",
    "updated_at",
}
APPLICATION_FIELDS = {
    "id",
    "job_id",
    "candidate_id",
    "cover_letter",
    "resume_url",
    "status",
    "created_at",
    "updated_at",
}
SENSITIVE = re.compile(r"password|hash|secret|token", re.IGNORECASE)


@dataclass
class Sample:
    """One instance of every resource, created through the API."""

    client: TestClient
    employer: dict[str, str]
    candidate: dict[str, str]
    user: dict[str, Any]
    job: dict[str, Any]
    application: dict[str, Any]

    def list_urls(self) -> dict[str, dict[str, str]]:
        """Every list endpoint with headers of a caller allowed to use it."""
        return {
            "/api/jobs": {},
            "/api/employer/jobs": self.employer,
            "/api/me/applications": self.candidate,
            f"/api/jobs/{self.job['id']}/applications": self.employer,
        }


@pytest.fixture
def sample(
    client: TestClient,
    accounts: Accounts,
    employer: dict[str, str],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> Sample:
    user = accounts.register("ada@example.com")
    candidate = {"Authorization": f"Bearer {accounts.login('ada@example.com')}"}
    job = job_board.create(employer)
    application = application_desk.submit(candidate, job["id"])
    return Sample(client, employer, candidate, user, job, application)


def test_the_api_offers_exactly_the_endpoints_of_the_srs(app: FastAPI) -> None:
    endpoints = {
        (method.upper(), re.sub(r"\{[^}]+\}", "{id}", path))
        for path, operations in app.openapi()["paths"].items()
        for method in operations
    }

    assert endpoints == SRS_ENDPOINTS


def test_user_objects_contain_the_contract_fields_and_no_credentials(sample: Sample) -> None:
    me = sample.client.get("/api/auth/me", headers=sample.candidate).json()

    for user in (sample.user, me):
        assert set(user) == USER_FIELDS
        assert user["role"] in {"Candidate", "Employer"}
        assert not [key for key in user if SENSITIVE.search(key)]
    assert "correct-horse-battery" not in str(me)


def test_login_returns_a_bearer_access_token_with_its_lifetime(sample: Sample) -> None:
    body = sample.client.post(
        "/api/auth/login",
        json={"email": "ada@example.com", "password": "correct-horse-battery"},
    ).json()

    assert set(body) == {"access_token", "token_type", "expires_in"}
    assert body["token_type"] == "bearer"
    assert body["expires_in"] > 0


def test_job_objects_contain_the_contract_fields(sample: Sample) -> None:
    client, job_id = sample.client, sample.job["id"]
    responses = [
        sample.job,
        client.get(f"/api/jobs/{job_id}").json(),
        client.get("/api/jobs").json()["items"][0],
        client.get("/api/employer/jobs", headers=sample.employer).json()["items"][0],
        client.patch(f"/api/jobs/{job_id}", json={"title": "New"}, headers=sample.employer).json(),
    ]

    for job in responses:
        assert set(job) == JOB_FIELDS
    assert sample.job["status"] == "Published"


def test_application_objects_contain_the_contract_fields(sample: Sample) -> None:
    client, application_id = sample.client, sample.application["id"]
    mine = client.get("/api/me/applications", headers=sample.candidate).json()["items"]
    applicants = client.get(
        f"/api/jobs/{sample.job['id']}/applications", headers=sample.employer
    ).json()["items"]
    updated = client.patch(
        f"/api/applications/{application_id}/status",
        json={"status": "Reviewed"},
        headers=sample.employer,
    ).json()

    assert set(sample.application) == APPLICATION_FIELDS
    assert set(updated) == APPLICATION_FIELDS
    # Listings add context fields; candidates see the job, employers the candidate.
    assert set(mine[0]) == APPLICATION_FIELDS | {"job_title", "company_name", "job_status"}
    assert set(applicants[0]) == APPLICATION_FIELDS | {"candidate_email"}
    assert applicants[0]["candidate_email"] == "ada@example.com"
    for item in (*mine, *applicants):
        assert not [key for key in item if SENSITIVE.search(key)]


def test_identifiers_are_integers_and_consistent_across_resources(sample: Sample) -> None:
    employer = sample.client.get("/api/auth/me", headers=sample.employer).json()
    references = (
        sample.user["id"],
        sample.job["id"],
        sample.job["employer_id"],
        sample.application["id"],
        sample.application["job_id"],
        sample.application["candidate_id"],
    )

    assert all(type(value) is int for value in references)
    assert sample.job["employer_id"] == employer["id"]
    assert sample.application["job_id"] == sample.job["id"]
    assert sample.application["candidate_id"] == sample.user["id"]


def test_timestamps_use_iso_8601_with_time_zone(sample: Sample) -> None:
    timestamps = [
        sample.user["created_at"],
        sample.job["created_at"],
        sample.job["updated_at"],
        sample.application["created_at"],
        sample.application["updated_at"],
    ]

    for value in timestamps:
        assert datetime.fromisoformat(value).utcoffset() is not None, value


def test_every_list_endpoint_returns_items_and_pagination_with_defaults(sample: Sample) -> None:
    for url, headers in sample.list_urls().items():
        response = sample.client.get(url, headers=headers)

        assert response.status_code == 200, url
        body = response.json()
        assert set(body) == {"items", "page", "page_size", "total"}, url
        assert (body["page"], body["page_size"], body["total"]) == (1, 10, 1), url
        assert len(body["items"]) == 1, url


def test_every_list_endpoint_honours_the_requested_page(sample: Sample) -> None:
    for url, headers in sample.list_urls().items():
        body = sample.client.get(f"{url}?page=2&page_size=5", headers=headers).json()

        assert (body["items"], body["page"], body["page_size"], body["total"]) == ([], 2, 5, 1)


@pytest.mark.parametrize(
    "query",
    ["page=0", "page=-1", "page=abc", "page=1.5", "page_size=0", "page_size=101", "page_size=x"],
)
def test_every_list_endpoint_rejects_invalid_pagination(sample: Sample, query: str) -> None:
    for url, headers in sample.list_urls().items():
        response = sample.client.get(f"{url}?{query}", headers=headers)

        assert response.status_code == 422, url


def test_malformed_json_bodies_are_rejected_as_invalid_input(sample: Sample) -> None:
    job_id, application_id = sample.job["id"], sample.application["id"]
    # Not applied for yet: permission and state checks run before body validation.
    open_job_id = JobBoard(sample.client).create(sample.employer)["id"]
    requests = [
        ("POST", "/api/auth/register", {}),
        ("POST", "/api/auth/login", {}),
        ("POST", "/api/jobs", sample.employer),
        ("PATCH", f"/api/jobs/{job_id}", sample.employer),
        ("POST", f"/api/jobs/{open_job_id}/applications", sample.candidate),
        ("PATCH", f"/api/applications/{application_id}/status", sample.employer),
    ]

    for method, url, headers in requests:
        for body in ('{"email": ', "[]", "null", '"text"'):
            response = sample.client.request(
                method,
                url,
                content=body,
                headers={**headers, "Content-Type": "application/json"},
            )
            assert response.status_code == 422, (url, body)
            assert response.headers["content-type"] == "application/json"


def test_errors_are_json_objects(sample: Sample) -> None:
    responses = [
        sample.client.get("/api/auth/me"),
        sample.client.post("/api/jobs", json={}, headers=sample.candidate),
        sample.client.get("/api/jobs/999999"),
        sample.client.post("/api/auth/register", json={"email": "x"}),
        sample.client.post(
            f"/api/jobs/{sample.job['id']}/applications",
            json={"cover_letter": "Applying twice for the same job here."},
            headers=sample.candidate,
        ),
    ]

    assert [response.status_code for response in responses] == [401, 403, 404, 422, 409]
    for response in responses:
        assert response.headers["content-type"] == "application/json"
        assert isinstance(response.json(), dict)
