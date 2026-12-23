"""HTTP behaviour of the job endpoints: management, permissions, validation and search."""

from collections.abc import AsyncIterator
from datetime import datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.config import Settings
from app.db.models import Job, OutboxEvent
from app.domain import Role
from app.main import create_app
from tests.conftest import PUBLIC_KEY, issue_token, running_client

EMPLOYER_ID, OTHER_EMPLOYER_ID, CANDIDATE_ID = 1, 2, 3
EMPLOYER = {"Authorization": f"Bearer {issue_token(EMPLOYER_ID, Role.EMPLOYER)}"}
OTHER_EMPLOYER = {"Authorization": f"Bearer {issue_token(OTHER_EMPLOYER_ID, Role.EMPLOYER)}"}
CANDIDATE = {"Authorization": f"Bearer {issue_token(CANDIDATE_ID, Role.CANDIDATE)}"}

VALID_JOB: dict[str, Any] = {
    "title": "Senior Backend Engineer",
    "company_name": "Acme Corp",
    "description": "Build and operate the services behind our recruitment platform.",
    "location": "Berlin, Germany",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}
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


@pytest.fixture
async def client(settings: Settings, engine: AsyncEngine) -> AsyncIterator[httpx.AsyncClient]:
    async with running_client(create_app(settings)) as client:
        yield client


async def create_job(
    client: httpx.AsyncClient, headers: dict[str, str] = EMPLOYER, **fields: Any
) -> dict[str, Any]:
    response = await client.post("/api/jobs", json=VALID_JOB | fields, headers=headers)
    assert response.status_code == 201, response.text
    job: dict[str, Any] = response.json()
    return job


async def close_job(client: httpx.AsyncClient, job_id: int) -> None:
    response = await client.patch(
        f"/api/jobs/{job_id}", json={"status": "Closed"}, headers=EMPLOYER
    )
    assert response.status_code == 200, response.text


async def outbox(session_factory: async_sessionmaker[AsyncSession]) -> list[OutboxEvent]:
    async with session_factory() as session:
        return list((await session.scalars(select(OutboxEvent).order_by(OutboxEvent.id))).all())


def is_aware_iso(value: str) -> bool:
    return datetime.fromisoformat(value).tzinfo is not None


# --- Creation -------------------------------------------------------------------------------


async def test_employer_creates_a_published_job(client: httpx.AsyncClient) -> None:
    response = await client.post("/api/jobs", json=VALID_JOB, headers=EMPLOYER)

    assert response.status_code == 201
    job = response.json()
    assert set(job) == JOB_FIELDS
    assert {name: job[name] for name in VALID_JOB} == VALID_JOB
    assert job["employer_id"] == EMPLOYER_ID
    assert job["status"] == "Published"
    assert isinstance(job["id"], int)
    assert is_aware_iso(job["created_at"])
    assert job["created_at"] == job["updated_at"]


async def test_creation_records_a_job_created_event(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    job = await create_job(client)

    [event] = await outbox(session_factory)
    assert event.event_type == "job.created"
    assert event.payload == {
        "job_id": job["id"],
        "employer_id": EMPLOYER_ID,
        "title": VALID_JOB["title"],
        "company_name": VALID_JOB["company_name"],
        "status": "Published",
        "version": 1,
        "updated_at": event.payload["updated_at"],
    }
    assert is_aware_iso(event.payload["updated_at"])


async def test_creation_trims_text_and_ignores_a_supplied_status(
    client: httpx.AsyncClient,
) -> None:
    job = await create_job(client, title="  Data Analyst  ", status="Closed")

    assert job["title"] == "Data Analyst"
    assert job["status"] == "Published"


@pytest.mark.parametrize(
    ("headers", "status_code"),
    [({}, 401), ({"Authorization": "Bearer invalid"}, 401), (CANDIDATE, 403)],
    ids=["anonymous", "invalid-token", "candidate"],
)
async def test_only_employers_create_jobs(
    client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    headers: dict[str, str],
    status_code: int,
) -> None:
    response = await client.post("/api/jobs", json=VALID_JOB, headers=headers)

    assert response.status_code == status_code
    assert await outbox(session_factory) == []
    if status_code == 403:
        assert response.json() == {"detail": "Only employer accounts can manage job postings."}


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("title", "ab"),
        ("title", "x" * 121),
        ("title", "   "),
        ("company_name", "A"),
        ("company_name", "x" * 101),
        ("description", "Too short to be useful."),
        ("description", "x" * 5001),
        ("location", "B"),
        ("location", "x" * 101),
        ("work_mode", "remote"),
        ("work_mode", "Office"),
        ("employment_type", "Contract"),
        ("employment_type", None),
        ("title", 42),
        ("title", "Dev\x00Ops Engineer"),
        ("description", "A role with a NUL \x00 character in its description."),
    ],
)
async def test_creation_rejects_invalid_fields(
    client: httpx.AsyncClient, field: str, value: Any
) -> None:
    response = await client.post("/api/jobs", json=VALID_JOB | {field: value}, headers=EMPLOYER)

    assert response.status_code == 422
    assert [error["loc"] for error in response.json()["detail"]] == [["body", field]]


@pytest.mark.parametrize("field", sorted(VALID_JOB))
async def test_creation_requires_every_field(client: httpx.AsyncClient, field: str) -> None:
    payload = {name: value for name, value in VALID_JOB.items() if name != field}

    response = await client.post("/api/jobs", json=payload, headers=EMPLOYER)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", field]


@pytest.mark.parametrize(
    "sizes",
    [
        {"title": 3, "company_name": 2, "description": 30, "location": 2},
        {"title": 120, "company_name": 100, "description": 5000, "location": 100},
    ],
    ids=["minimum", "maximum"],
)
async def test_creation_accepts_the_boundary_lengths(
    client: httpx.AsyncClient, sizes: dict[str, int]
) -> None:
    fields = {name: "x" * size for name, size in sizes.items()}

    response = await client.post("/api/jobs", json=VALID_JOB | fields, headers=EMPLOYER)

    assert response.status_code == 201
    assert {name: len(response.json()[name]) for name in sizes} == sizes


async def test_validation_errors_do_not_echo_submitted_values(client: httpx.AsyncClient) -> None:
    response = await client.post("/api/jobs", json=VALID_JOB | {"title": "<b"}, headers=EMPLOYER)

    assert response.status_code == 422
    assert set(response.json()["detail"][0]) == {"loc", "msg", "type"}


# --- Details --------------------------------------------------------------------------------


async def test_anyone_can_read_a_published_job(client: httpx.AsyncClient) -> None:
    job = await create_job(client)

    anonymous = await client.get(f"/api/jobs/{job['id']}")
    candidate = await client.get(f"/api/jobs/{job['id']}", headers=CANDIDATE)

    assert anonymous.status_code == 200
    assert anonymous.json() == job
    assert candidate.json() == job


@pytest.mark.parametrize(
    ("path", "status_code"),
    [
        ("/api/jobs/999", 404),
        ("/api/jobs/0", 422),
        ("/api/jobs/-1", 422),
        ("/api/jobs/abc", 422),
        (f"/api/jobs/{2**63}", 422),
    ],
)
async def test_unknown_or_invalid_job_ids(
    client: httpx.AsyncClient, path: str, status_code: int
) -> None:
    response = await client.get(path)

    assert response.status_code == status_code
    if status_code == 404:
        assert response.json() == {"detail": "Job not found."}


async def test_closed_jobs_are_visible_only_to_their_owner(client: httpx.AsyncClient) -> None:
    job = await create_job(client)
    await close_job(client, job["id"])
    path = f"/api/jobs/{job['id']}"

    for headers in ({}, CANDIDATE, OTHER_EMPLOYER):
        response = await client.get(path, headers=headers)
        assert response.status_code == 404
    owner_view = await client.get(path, headers=EMPLOYER)
    assert owner_view.status_code == 200
    assert owner_view.json()["status"] == "Closed"


async def test_job_details_reject_an_invalid_token(client: httpx.AsyncClient) -> None:
    job = await create_job(client)

    response = await client.get(
        f"/api/jobs/{job['id']}", headers={"Authorization": "Bearer expired"}
    )

    assert response.status_code == 401


# --- Updates and closing --------------------------------------------------------------------


async def test_owner_updates_some_fields(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    job = await create_job(client)

    response = await client.patch(
        f"/api/jobs/{job['id']}",
        json={"title": "Staff Backend Engineer", "work_mode": "Remote"},
        headers=EMPLOYER,
    )

    assert response.status_code == 200
    updated = response.json()
    assert updated["title"] == "Staff Backend Engineer"
    assert updated["work_mode"] == "Remote"
    assert updated["description"] == job["description"]
    assert updated["created_at"] == job["created_at"]
    assert updated["updated_at"] >= job["updated_at"]
    events = await outbox(session_factory)
    assert [(e.event_type, e.payload["version"]) for e in events] == [
        ("job.created", 1),
        ("job.updated", 2),
    ]
    assert events[1].payload["title"] == "Staff Backend Engineer"


async def test_closing_hides_the_job_and_emits_job_closed(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    job = await create_job(client)

    response = await client.patch(
        f"/api/jobs/{job['id']}", json={"status": "Closed"}, headers=EMPLOYER
    )

    assert response.status_code == 200
    assert response.json()["status"] == "Closed"
    events = await outbox(session_factory)
    assert events[-1].event_type == "job.closed"
    assert events[-1].payload | {"updated_at": None} == {
        "job_id": job["id"],
        "employer_id": EMPLOYER_ID,
        "title": job["title"],
        "company_name": job["company_name"],
        "status": "Closed",
        "version": 2,
        "updated_at": None,
    }
    search = (await client.get("/api/jobs")).json()
    assert search["items"] == []
    assert search["total"] == 0


async def test_a_closed_job_can_be_published_again(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    job = await create_job(client)
    await close_job(client, job["id"])

    response = await client.patch(
        f"/api/jobs/{job['id']}", json={"status": "Published"}, headers=EMPLOYER
    )

    assert response.json()["status"] == "Published"
    assert [e.event_type for e in await outbox(session_factory)] == [
        "job.created",
        "job.closed",
        "job.updated",
    ]
    assert (await client.get("/api/jobs")).json()["total"] == 1


@pytest.mark.parametrize("payload", [{}, {"title": VALID_JOB["title"], "status": "Published"}])
async def test_updates_without_changes_emit_no_event(
    client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    payload: dict[str, Any],
) -> None:
    job = await create_job(client)

    response = await client.patch(f"/api/jobs/{job['id']}", json=payload, headers=EMPLOYER)

    assert response.status_code == 200
    assert response.json() == job
    assert len(await outbox(session_factory)) == 1


@pytest.mark.parametrize(
    ("headers", "status_code", "detail"),
    [
        ({}, 401, "Authentication required: provide a valid access token."),
        (CANDIDATE, 403, "Only employer accounts can manage job postings."),
        (OTHER_EMPLOYER, 403, "You can only change your own job postings."),
    ],
    ids=["anonymous", "candidate", "other-employer"],
)
async def test_only_the_owner_can_change_a_job(
    client: httpx.AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    headers: dict[str, str],
    status_code: int,
    detail: str,
) -> None:
    job = await create_job(client)

    for payload in ({"title": "Hijacked title"}, {"status": "Closed"}):
        response = await client.patch(f"/api/jobs/{job['id']}", json=payload, headers=headers)
        assert response.status_code == status_code
        assert response.json() == {"detail": detail}

    assert (await client.get(f"/api/jobs/{job['id']}")).json() == job
    assert len(await outbox(session_factory)) == 1


async def test_jobs_cannot_be_deleted(client: httpx.AsyncClient) -> None:
    # Job deletion is outside the SRS scope; closing is the only way to withdraw a job.
    job = await create_job(client)

    response = await client.delete(f"/api/jobs/{job['id']}", headers=EMPLOYER)

    assert response.status_code == 405
    assert (await client.get(f"/api/jobs/{job['id']}")).json() == job


async def test_updating_an_unknown_job_returns_404(client: httpx.AsyncClient) -> None:
    response = await client.patch("/api/jobs/999", json={"status": "Closed"}, headers=EMPLOYER)

    assert response.status_code == 404


@pytest.mark.parametrize(
    "payload",
    [
        {"title": "ab"},
        {"description": "short"},
        {"status": "Archived"},
        {"status": None},
        {"title": None},
        {"work_mode": "Anywhere"},
        {"location": "Ber\x00lin"},
    ],
)
async def test_updates_are_validated(client: httpx.AsyncClient, payload: dict[str, Any]) -> None:
    job = await create_job(client)

    response = await client.patch(f"/api/jobs/{job['id']}", json=payload, headers=EMPLOYER)

    assert response.status_code == 422
    assert (await client.get(f"/api/jobs/{job['id']}")).json() == job


async def test_versions_increase_with_every_change(
    client: httpx.AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    job = await create_job(client)
    for payload in ({"location": "Munich"}, {"title": "Lead Engineer"}, {"status": "Closed"}):
        response = await client.patch(f"/api/jobs/{job['id']}", json=payload, headers=EMPLOYER)
        assert response.status_code == 200

    assert [e.payload["version"] for e in await outbox(session_factory)] == [1, 2, 3, 4]
    async with session_factory() as session:
        stored = await session.get(Job, job["id"])
        assert stored is not None
        assert stored.version == 4


# --- Public search --------------------------------------------------------------------------


async def test_search_lists_published_jobs_newest_first(client: httpx.AsyncClient) -> None:
    first = await create_job(client, title="First job")
    second = await create_job(client, title="Second job")
    third = await create_job(client, title="Third job")
    await close_job(client, second["id"])

    response = await client.get("/api/jobs")

    assert response.status_code == 200
    body = response.json()
    assert [job["id"] for job in body["items"]] == [third["id"], first["id"]]
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 2)
    assert set(body["items"][0]) == JOB_FIELDS


async def test_search_matches_title_or_company_case_insensitively(
    client: httpx.AsyncClient,
) -> None:
    python = await create_job(client, title="Python Developer", company_name="Snake Works")
    data = await create_job(client, title="Data Analyst", company_name="PyData GmbH")
    await create_job(client, title="Designer", company_name="Studio Nine")

    titles = await client.get("/api/jobs", params={"q": "  pYtHoN "})
    both = await client.get("/api/jobs", params={"q": "py"})

    assert [job["id"] for job in titles.json()["items"]] == [python["id"]]
    assert [job["id"] for job in both.json()["items"]] == [data["id"], python["id"]]


async def test_filters_combine_with_and(client: httpx.AsyncClient) -> None:
    match = await create_job(
        client, location="Berlin", work_mode="Remote", employment_type="Part-time"
    )
    await create_job(client, location="Berlin", work_mode="Remote", employment_type="Full-time")
    await create_job(client, location="Berlin", work_mode="On-site", employment_type="Part-time")
    await create_job(client, location="Hamburg", work_mode="Remote", employment_type="Part-time")

    response = await client.get(
        "/api/jobs",
        params={"location": "BERL", "work_mode": "Remote", "employment_type": "Part-time"},
    )

    assert [job["id"] for job in response.json()["items"]] == [match["id"]]
    assert response.json()["total"] == 1


async def test_each_filter_applies_on_its_own(client: httpx.AsyncClient) -> None:
    remote = await create_job(client, work_mode="Remote", location="Lisbon")
    internship = await create_job(client, employment_type="Internship", location="Porto")

    by_mode = await client.get("/api/jobs", params={"work_mode": "Remote"})
    by_type = await client.get("/api/jobs", params={"employment_type": "Internship"})
    by_location = await client.get("/api/jobs", params={"location": "porto"})

    assert [job["id"] for job in by_mode.json()["items"]] == [remote["id"]]
    assert [job["id"] for job in by_type.json()["items"]] == [internship["id"]]
    assert [job["id"] for job in by_location.json()["items"]] == [internship["id"]]


async def test_search_treats_wildcards_literally(client: httpx.AsyncClient) -> None:
    discount = await create_job(client, title="Sales 50% commission")
    await create_job(client, title="Sales Associate")

    percent = await client.get("/api/jobs", params={"q": "50%"})
    underscore = await client.get("/api/jobs", params={"q": "_"})

    assert [job["id"] for job in percent.json()["items"]] == [discount["id"]]
    assert underscore.json()["total"] == 0


async def test_blank_search_parameters_are_ignored(client: httpx.AsyncClient) -> None:
    await create_job(client)

    response = await client.get(
        "/api/jobs", params={"q": " ", "location": "", "work_mode": "", "employment_type": ""}
    )

    assert response.status_code == 200
    assert response.json()["total"] == 1


async def test_pagination_returns_every_job_exactly_once(client: httpx.AsyncClient) -> None:
    created = [(await create_job(client, title=f"Job number {n}"))["id"] for n in range(23)]

    pages = [(await client.get("/api/jobs", params={"page": page})).json() for page in (1, 2, 3)]

    assert [len(page["items"]) for page in pages] == [10, 10, 3]
    assert {page["total"] for page in pages} == {23}
    assert [page["page"] for page in pages] == [1, 2, 3]
    listed = [job["id"] for page in pages for job in page["items"]]
    assert listed == list(reversed(created))


async def test_any_positive_page_size_is_accepted(client: httpx.AsyncClient) -> None:
    for n in range(3):
        await create_job(client, title=f"Job number {n}")

    for page_size in (1, 100, 1000, 2**31 - 1):
        response = await client.get("/api/jobs", params={"page_size": page_size})
        assert response.status_code == 200
        body = response.json()
        assert (body["page_size"], body["total"]) == (page_size, 3)
        assert len(body["items"]) == min(page_size, 3)


async def test_custom_page_size_and_pages_past_the_end(client: httpx.AsyncClient) -> None:
    for n in range(5):
        await create_job(client, title=f"Job number {n}")

    page = await client.get("/api/jobs", params={"page": 2, "page_size": 3})
    beyond = await client.get("/api/jobs", params={"page": 9, "page_size": 3})

    assert (len(page.json()["items"]), page.json()["page_size"], page.json()["total"]) == (2, 3, 5)
    assert beyond.status_code == 200
    assert beyond.json()["items"] == []
    assert beyond.json()["total"] == 5


@pytest.mark.parametrize(
    "params",
    [
        {"page": 0},
        {"page": -1},
        {"page": "abc"},
        {"page": 2**31},
        {"page_size": 0},
        {"page_size": -5},
        {"page_size": 2**31},
        {"page_size": "ten"},
        {"work_mode": "Office"},
        {"employment_type": "full-time"},
        {"q": "x" * 201},
        {"q": "\x00"},
        {"location": "Berlin\x00"},
    ],
)
async def test_search_rejects_invalid_parameters(
    client: httpx.AsyncClient, params: dict[str, Any]
) -> None:
    response = await client.get("/api/jobs", params=params)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][0] == "query"


# --- Employer listing -----------------------------------------------------------------------


async def test_employers_list_their_own_jobs_including_closed(client: httpx.AsyncClient) -> None:
    first = await create_job(client, title="Open role")
    closed = await create_job(client, title="Filled role")
    await close_job(client, closed["id"])
    await create_job(client, headers=OTHER_EMPLOYER, title="Someone else's role")

    response = await client.get("/api/employer/jobs", headers=EMPLOYER)

    assert response.status_code == 200
    body = response.json()
    assert [(job["id"], job["status"]) for job in body["items"]] == [
        (closed["id"], "Closed"),
        (first["id"], "Published"),
    ]
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 2)


async def test_employer_listing_is_paginated(client: httpx.AsyncClient) -> None:
    for n in range(4):
        await create_job(client, title=f"Job number {n}")

    response = await client.get(
        "/api/employer/jobs", params={"page": 2, "page_size": 3}, headers=EMPLOYER
    )

    assert (len(response.json()["items"]), response.json()["total"]) == (1, 4)


@pytest.mark.parametrize(
    ("headers", "status_code"), [({}, 401), (CANDIDATE, 403)], ids=["anonymous", "candidate"]
)
async def test_employer_listing_requires_an_employer(
    client: httpx.AsyncClient, headers: dict[str, str], status_code: int
) -> None:
    response = await client.get("/api/employer/jobs", headers=headers)

    assert response.status_code == status_code


async def test_employer_listing_rejects_invalid_pagination(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/employer/jobs", params={"page": 0}, headers=EMPLOYER)

    assert response.status_code == 422


# --- Database outage ------------------------------------------------------------------------


async def test_database_outage_returns_503(tmp_path: Path) -> None:
    unreachable = f"sqlite+aiosqlite:///{tmp_path / 'missing-dir' / 'db.sqlite'}"
    settings = Settings(database_url=unreachable, events_enabled=False, jwt_public_key=PUBLIC_KEY)

    async with running_client(create_app(settings)) as client:
        search = await client.get("/api/jobs")
        creation = await client.post("/api/jobs", json=VALID_JOB, headers=EMPLOYER)

    assert search.status_code == 503
    assert creation.status_code == 503
    assert search.json() == {"detail": "The service is temporarily unavailable."}
