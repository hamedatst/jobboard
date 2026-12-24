"""HTTP behaviour of the application endpoints: submission, tracking, review and permissions.

Jobs and accounts reach this service only through events, so the tests feed ``job.*`` and
``user.registered`` events through the real event processor to build the read models.
"""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.config import Settings
from app.db.models import Application
from app.domain import Role
from app.events.envelope import EventEnvelope
from app.events.handlers import build_handlers
from app.events.processor import EventProcessor
from app.main import create_app
from tests.conftest import PUBLIC_KEY, issue_token, running_client

CANDIDATE_ID, OTHER_CANDIDATE_ID = 11, 12
EMPLOYER_ID, OTHER_EMPLOYER_ID = 21, 22
CANDIDATE = {"Authorization": f"Bearer {issue_token(CANDIDATE_ID, Role.CANDIDATE)}"}
OTHER_CANDIDATE = {"Authorization": f"Bearer {issue_token(OTHER_CANDIDATE_ID, Role.CANDIDATE)}"}
EMPLOYER = {"Authorization": f"Bearer {issue_token(EMPLOYER_ID, Role.EMPLOYER)}"}
OTHER_EMPLOYER = {"Authorization": f"Bearer {issue_token(OTHER_EMPLOYER_ID, Role.EMPLOYER)}"}

JOB_ID, OTHER_JOB_ID, UNKNOWN_JOB_ID = 100, 101, 999
COVER_LETTER = "I would love to join your team and help build the platform."
RESUME_URL = "https://example.com/cv/ada-lovelace.pdf"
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
BASE_TIME = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)


class Replication:
    """Delivers events to the service exactly as the consumer does."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._processor = EventProcessor(session_factory, build_handlers())

    async def job(
        self,
        job_id: int = JOB_ID,
        *,
        employer_id: int = EMPLOYER_ID,
        status: str = "Published",
        version: int = 1,
        title: str = "Backend Engineer",
        company_name: str = "Acme",
    ) -> None:
        if version == 1:
            event_type = "job.created"
        else:
            event_type = "job.closed" if status == "Closed" else "job.updated"
        data = {
            "job_id": job_id,
            "employer_id": employer_id,
            "title": title,
            "company_name": company_name,
            "status": status,
            "version": version,
            "updated_at": (BASE_TIME + timedelta(minutes=version)).isoformat(),
        }
        await self._processor.process(EventEnvelope.new(event_type, data, producer="jobs"))

    async def user(self, user_id: int, email: str, role: Role = Role.CANDIDATE) -> None:
        data = {"user_id": user_id, "email": email, "role": role.value}
        await self._processor.process(
            EventEnvelope.new("user.registered", data, producer="identity")
        )


@pytest.fixture
async def client(settings: Settings, engine: AsyncEngine) -> AsyncIterator[httpx.AsyncClient]:
    async with running_client(create_app(settings)) as client:
        yield client


@pytest.fixture
async def replication(session_factory: async_sessionmaker[AsyncSession]) -> Replication:
    replication = Replication(session_factory)
    await replication.user(CANDIDATE_ID, "ada@example.com")
    await replication.user(OTHER_CANDIDATE_ID, "grace@example.com")
    await replication.user(EMPLOYER_ID, "hr@acme.example", Role.EMPLOYER)
    await replication.job(JOB_ID)
    await replication.job(OTHER_JOB_ID, title="Data Analyst", company_name="Globex")
    return replication


async def apply(
    client: httpx.AsyncClient,
    job_id: int = JOB_ID,
    headers: dict[str, str] = CANDIDATE,
    **fields: Any,
) -> dict[str, Any]:
    response = await client.post(
        f"/api/jobs/{job_id}/applications",
        json={"cover_letter": COVER_LETTER, "resume_url": RESUME_URL} | fields,
        headers=headers,
    )
    assert response.status_code == 201, response.text
    application: dict[str, Any] = response.json()
    return application


async def stored(session_factory: async_sessionmaker[AsyncSession]) -> list[Application]:
    async with session_factory() as session:
        return list((await session.scalars(select(Application).order_by(Application.id))).all())


def is_aware_iso(value: str) -> bool:
    return datetime.fromisoformat(value).tzinfo is not None


# --- Submission -----------------------------------------------------------------------------


async def test_candidate_applies_for_a_published_job(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    response = await client.post(
        f"/api/jobs/{JOB_ID}/applications",
        json={"cover_letter": f"  {COVER_LETTER}\n", "resume_url": f" {RESUME_URL} "},
        headers=CANDIDATE,
    )

    assert response.status_code == 201
    body = response.json()
    assert set(body) == APPLICATION_FIELDS
    assert body["job_id"] == JOB_ID
    assert body["candidate_id"] == CANDIDATE_ID
    assert body["cover_letter"] == COVER_LETTER  # trimmed
    assert body["resume_url"] == RESUME_URL
    assert body["status"] == "Submitted"
    assert is_aware_iso(body["created_at"])
    assert body["created_at"] == body["updated_at"]

    [application] = await stored(session_factory)
    assert application.id == body["id"]
    assert (application.job_id, application.candidate_id) == (JOB_ID, CANDIDATE_ID)
    assert application.status == "Submitted"


@pytest.mark.parametrize("payload", [{}, {"resume_url": None}], ids=["omitted", "null"])
async def test_the_resume_url_is_optional(
    client: httpx.AsyncClient, replication: Replication, payload: dict[str, Any]
) -> None:
    response = await client.post(
        f"/api/jobs/{JOB_ID}/applications",
        json={"cover_letter": COVER_LETTER} | payload,
        headers=CANDIDATE,
    )

    assert response.status_code == 201
    assert response.json()["resume_url"] is None


async def test_a_candidate_cannot_apply_twice_for_the_same_job(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await apply(client)

    response = await client.post(
        f"/api/jobs/{JOB_ID}/applications",
        json={"cover_letter": "A second, different cover letter for the same job."},
        headers=CANDIDATE,
    )

    assert response.status_code == 409
    assert response.json() == {
        "detail": "You have already applied for this job.",
        "code": "duplicate_application",
    }
    assert len(await stored(session_factory)) == 1


async def test_candidates_apply_independently_and_to_several_jobs(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await apply(client, JOB_ID, CANDIDATE)
    await apply(client, OTHER_JOB_ID, CANDIDATE)
    await apply(client, JOB_ID, OTHER_CANDIDATE)

    assert len(await stored(session_factory)) == 3


async def test_a_closed_job_no_longer_accepts_applications(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await replication.job(JOB_ID, status="Closed", version=2)

    response = await client.post(
        f"/api/jobs/{JOB_ID}/applications", json={"cover_letter": COVER_LETTER}, headers=CANDIDATE
    )

    assert response.status_code == 409
    assert response.json() == {
        "detail": "This job is closed and no longer accepts applications.",
        "code": "job_closed",
    }
    assert await stored(session_factory) == []


async def test_a_republished_job_accepts_applications_again(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    await replication.job(JOB_ID, status="Closed", version=2)
    await replication.job(JOB_ID, status="Published", version=3)

    await apply(client)


async def test_applying_again_to_a_closed_job_reports_the_existing_application(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    await apply(client)
    await replication.job(JOB_ID, status="Closed", version=2)

    response = await client.post(
        f"/api/jobs/{JOB_ID}/applications", json={"cover_letter": COVER_LETTER}, headers=CANDIDATE
    )

    assert response.status_code == 409
    assert response.json()["code"] == "duplicate_application"


async def test_applying_for_an_unknown_job_returns_404(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    response = await client.post(
        f"/api/jobs/{UNKNOWN_JOB_ID}/applications",
        json={"cover_letter": COVER_LETTER},
        headers=CANDIDATE,
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Job not found."}


async def test_employers_cannot_apply(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    for headers in (EMPLOYER, OTHER_EMPLOYER):
        response = await client.post(
            f"/api/jobs/{JOB_ID}/applications",
            json={"cover_letter": COVER_LETTER},
            headers=headers,
        )
        assert response.status_code == 403
        assert response.json() == {
            "detail": "Only candidate accounts can apply for jobs and track applications."
        }
    assert await stored(session_factory) == []


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Bearer not-a-token"}],
    ids=["anonymous", "invalid-token"],
)
async def test_applying_requires_authentication(
    client: httpx.AsyncClient, replication: Replication, headers: dict[str, str]
) -> None:
    response = await client.post(
        f"/api/jobs/{JOB_ID}/applications", json={"cover_letter": COVER_LETTER}, headers=headers
    )

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"cover_letter": None},
        {"cover_letter": 12345678901234567890},
        {"cover_letter": "x" * 19},
        {"cover_letter": " " * 25},
        {"cover_letter": "  " + "x" * 19 + "  "},
        {"cover_letter": "x" * 1001},
        {"cover_letter": "x" * 30 + "\x00"},
        {"cover_letter": COVER_LETTER, "resume_url": ""},
        {"cover_letter": COVER_LETTER, "resume_url": "   "},
        {"cover_letter": COVER_LETTER, "resume_url": "example.com/cv.pdf"},
        {"cover_letter": COVER_LETTER, "resume_url": "/cv.pdf"},
        {"cover_letter": COVER_LETTER, "resume_url": "ftp://example.com/cv.pdf"},
        {"cover_letter": COVER_LETTER, "resume_url": "javascript:alert(1)"},
        {"cover_letter": COVER_LETTER, "resume_url": "http:example.com"},
        {"cover_letter": COVER_LETTER, "resume_url": "https://"},
        {"cover_letter": COVER_LETTER, "resume_url": "https://exa mple.com/cv"},
        {"cover_letter": COVER_LETTER, "resume_url": "https://example.com/\x00"},
        {"cover_letter": COVER_LETTER, "resume_url": "https://example.com/\u202ecv.pdf"},
        {"cover_letter": COVER_LETTER, "resume_url": "https://example.com/" + "a" * 2029},
        {"cover_letter": COVER_LETTER, "resume_url": ["https://example.com"]},
    ],
    ids=[
        "missing-letter",
        "null-letter",
        "number-letter",
        "short-letter",
        "blank-letter",
        "short-after-trim",
        "long-letter",
        "nul-letter",
        "empty-url",
        "blank-url",
        "no-scheme",
        "relative",
        "ftp",
        "javascript",
        "no-slashes",
        "no-host",
        "space",
        "nul-url",
        "format-character",
        "long-url",
        "list-url",
    ],
)
async def test_invalid_submissions_are_rejected(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
    payload: dict[str, Any],
) -> None:
    response = await client.post(
        f"/api/jobs/{JOB_ID}/applications", json=payload, headers=CANDIDATE
    )

    assert response.status_code == 422
    assert await stored(session_factory) == []


async def test_a_request_without_a_json_body_is_rejected(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    response = await client.post(f"/api/jobs/{JOB_ID}/applications", headers=CANDIDATE)

    assert response.status_code == 422


async def test_boundary_lengths_are_accepted(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    shortest = await apply(client, JOB_ID, cover_letter="x" * 20, resume_url=None)
    longest_url = "https://example.com/" + "a" * 2028
    longest = await apply(client, OTHER_JOB_ID, cover_letter="y" * 1000, resume_url=longest_url)

    assert shortest["cover_letter"] == "x" * 20
    assert longest["cover_letter"] == "y" * 1000
    assert longest["resume_url"] == longest_url


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost:8080/cv",
        "https://cv.example.org/ada?format=pdf#page=2",
        "HTTPS://EXAMPLE.COM/CV.PDF",
        "https://example.com",
    ],
)
async def test_valid_resume_urls_are_stored_as_entered(
    client: httpx.AsyncClient, replication: Replication, url: str
) -> None:
    application = await apply(client, resume_url=url)

    assert application["resume_url"] == url


async def test_validation_errors_do_not_echo_submitted_values(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    secret = "do-not-echo-this-value"
    response = await client.post(
        f"/api/jobs/{JOB_ID}/applications",
        json={"cover_letter": secret, "resume_url": f"ftp://{secret}"},
        headers=CANDIDATE,
    )

    assert response.status_code == 422
    assert secret not in response.text


@pytest.mark.parametrize("job_id", ["0", "-1", "abc", str(2**63)])
async def test_invalid_job_ids_are_rejected(
    client: httpx.AsyncClient, replication: Replication, job_id: str
) -> None:
    submit = await client.post(
        f"/api/jobs/{job_id}/applications", json={"cover_letter": COVER_LETTER}, headers=CANDIDATE
    )
    listing = await client.get(f"/api/jobs/{job_id}/applications", headers=EMPLOYER)

    assert submit.status_code == 422
    assert listing.status_code == 422


# --- Candidate tracking ---------------------------------------------------------------------


async def test_candidates_see_their_own_applications_newest_first(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    first = await apply(client, JOB_ID)
    second = await apply(client, OTHER_JOB_ID)
    await apply(client, JOB_ID, OTHER_CANDIDATE)  # someone else's application

    response = await client.get("/api/me/applications", headers=CANDIDATE)

    assert response.status_code == 200
    body = response.json()
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 2)
    assert [item["id"] for item in body["items"]] == [second["id"], first["id"]]
    newest = body["items"][0]
    assert set(newest) == APPLICATION_FIELDS | {"job_title", "company_name", "job_status"}
    assert newest["job_title"] == "Data Analyst"
    assert newest["company_name"] == "Globex"
    assert newest["job_status"] == "Published"
    assert newest["status"] == "Submitted"
    assert is_aware_iso(newest["created_at"])


async def test_candidates_without_applications_get_an_empty_page(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    response = await client.get("/api/me/applications", headers=CANDIDATE)

    assert response.status_code == 200
    assert response.json() == {"items": [], "page": 1, "page_size": 10, "total": 0}


async def test_candidates_can_look_up_their_application_to_one_job(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    await apply(client, JOB_ID)
    other = await apply(client, OTHER_JOB_ID)

    found = await client.get(
        "/api/me/applications", params={"job_id": OTHER_JOB_ID}, headers=CANDIDATE
    )
    missing = await client.get(
        "/api/me/applications", params={"job_id": JOB_ID}, headers=OTHER_CANDIDATE
    )

    assert [item["id"] for item in found.json()["items"]] == [other["id"]]
    assert found.json()["total"] == 1
    assert missing.json()["total"] == 0


async def test_candidate_listings_are_paginated_without_gaps_or_overlaps(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    for job_id in range(200, 205):
        await replication.job(job_id, title=f"Job {job_id}")
        await apply(client, job_id)

    pages = [
        (
            await client.get(
                "/api/me/applications", params={"page": page, "page_size": 2}, headers=CANDIDATE
            )
        ).json()
        for page in (1, 2, 3, 4)
    ]

    titles = [item["job_title"] for page in pages for item in page["items"]]
    assert titles == [f"Job {job_id}" for job_id in range(204, 199, -1)]
    assert [page["total"] for page in pages] == [5, 5, 5, 5]
    assert pages[3]["items"] == []
    assert (pages[1]["page"], pages[1]["page_size"]) == (2, 2)


@pytest.mark.parametrize(
    "params",
    [
        {"page": 0},
        {"page": -1},
        {"page": "first"},
        {"page_size": 0},
        {"page_size": "ten"},
        {"page": 2**31},
        {"job_id": 0},
        {"job_id": "abc"},
    ],
)
async def test_invalid_listing_parameters_are_rejected(
    client: httpx.AsyncClient, replication: Replication, params: dict[str, Any]
) -> None:
    own = await client.get("/api/me/applications", params=params, headers=CANDIDATE)

    assert own.status_code == 422
    if "job_id" not in params:
        applicants = await client.get(
            f"/api/jobs/{JOB_ID}/applications", params=params, headers=EMPLOYER
        )
        assert applicants.status_code == 422


async def test_only_candidates_have_an_application_list(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    employer = await client.get("/api/me/applications", headers=EMPLOYER)
    anonymous = await client.get("/api/me/applications")

    assert employer.status_code == 403
    assert anonymous.status_code == 401


async def test_listings_follow_job_changes(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    await apply(client)
    await replication.job(JOB_ID, version=2, title="Senior Backend Engineer")

    [item] = (await client.get("/api/me/applications", headers=CANDIDATE)).json()["items"]

    assert item["job_title"] == "Senior Backend Engineer"


# --- Retention after closing ----------------------------------------------------------------


async def test_applications_remain_after_the_job_is_closed(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    application = await apply(client)
    await replication.job(JOB_ID, status="Closed", version=2)

    own = (await client.get("/api/me/applications", headers=CANDIDATE)).json()
    applicants = (await client.get(f"/api/jobs/{JOB_ID}/applications", headers=EMPLOYER)).json()
    review = await client.patch(
        f"/api/applications/{application['id']}/status",
        json={"status": "Reviewed"},
        headers=EMPLOYER,
    )

    assert [item["id"] for item in own["items"]] == [application["id"]]
    assert own["items"][0]["job_status"] == "Closed"
    assert [item["id"] for item in applicants["items"]] == [application["id"]]
    assert review.status_code == 200  # closed jobs can still be reviewed
    assert [row.id for row in await stored(session_factory)] == [application["id"]]


# --- Employer applicant listing -------------------------------------------------------------


async def test_the_owner_sees_the_applicants_of_a_job(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    ada = await apply(client, JOB_ID, CANDIDATE)
    grace = await apply(client, JOB_ID, OTHER_CANDIDATE, resume_url=None)
    await apply(client, OTHER_JOB_ID, CANDIDATE)  # another job

    response = await client.get(f"/api/jobs/{JOB_ID}/applications", headers=EMPLOYER)

    assert response.status_code == 200
    body = response.json()
    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 2)
    assert [item["id"] for item in body["items"]] == [grace["id"], ada["id"]]
    newest, oldest = body["items"]
    assert set(newest) == APPLICATION_FIELDS | {"candidate_email"}
    assert newest["candidate_email"] == "grace@example.com"
    assert newest["resume_url"] is None
    assert oldest["candidate_email"] == "ada@example.com"
    assert oldest["cover_letter"] == COVER_LETTER
    assert oldest["resume_url"] == RESUME_URL


async def test_applicant_listings_are_paginated(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    await apply(client, JOB_ID, CANDIDATE)
    await apply(client, JOB_ID, OTHER_CANDIDATE)

    first = await client.get(
        f"/api/jobs/{JOB_ID}/applications", params={"page_size": 1}, headers=EMPLOYER
    )
    second = await client.get(
        f"/api/jobs/{JOB_ID}/applications", params={"page": 2, "page_size": 1}, headers=EMPLOYER
    )

    assert [item["candidate_id"] for item in first.json()["items"]] == [OTHER_CANDIDATE_ID]
    assert [item["candidate_id"] for item in second.json()["items"]] == [CANDIDATE_ID]
    assert first.json()["total"] == second.json()["total"] == 2


async def test_a_job_without_applications_has_an_empty_applicant_list(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    response = await client.get(f"/api/jobs/{JOB_ID}/applications", headers=EMPLOYER)

    assert response.status_code == 200
    assert response.json() == {"items": [], "page": 1, "page_size": 10, "total": 0}


async def test_the_email_is_null_until_the_account_is_replicated(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    newcomer_id = 13
    newcomer = {"Authorization": f"Bearer {issue_token(newcomer_id, Role.CANDIDATE)}"}
    await apply(client, JOB_ID, newcomer)

    before = (await client.get(f"/api/jobs/{JOB_ID}/applications", headers=EMPLOYER)).json()
    await replication.user(newcomer_id, "newcomer@example.com")
    after = (await client.get(f"/api/jobs/{JOB_ID}/applications", headers=EMPLOYER)).json()

    assert before["items"][0]["candidate_email"] is None
    assert after["items"][0]["candidate_email"] == "newcomer@example.com"


async def test_only_the_owner_sees_a_jobs_applicants(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    await apply(client)

    other_employer = await client.get(f"/api/jobs/{JOB_ID}/applications", headers=OTHER_EMPLOYER)
    candidate = await client.get(f"/api/jobs/{JOB_ID}/applications", headers=CANDIDATE)
    anonymous = await client.get(f"/api/jobs/{JOB_ID}/applications")

    assert other_employer.status_code == 403
    assert other_employer.json() == {
        "detail": "You can only review applications to your own job postings."
    }
    assert candidate.status_code == 403
    assert candidate.json() == {"detail": "Only employer accounts can review applications."}
    assert anonymous.status_code == 401


async def test_listing_applicants_of_an_unknown_job_returns_404(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    response = await client.get(f"/api/jobs/{UNKNOWN_JOB_ID}/applications", headers=EMPLOYER)

    assert response.status_code == 404


# --- Status updates -------------------------------------------------------------------------


async def test_the_owner_updates_an_application_status(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    application = await apply(client)

    for status in ("Reviewed", "Rejected", "Submitted"):
        response = await client.patch(
            f"/api/applications/{application['id']}/status",
            json={"status": status},
            headers=EMPLOYER,
        )
        assert response.status_code == 200
        body = response.json()
        assert set(body) == APPLICATION_FIELDS
        assert body["status"] == status
        assert body["created_at"] == application["created_at"]
        assert body["updated_at"] > application["created_at"]
        [row] = await stored(session_factory)
        assert row.status == status


async def test_the_candidate_sees_the_updated_status(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    application = await apply(client)
    await client.patch(
        f"/api/applications/{application['id']}/status",
        json={"status": "Reviewed"},
        headers=EMPLOYER,
    )

    [item] = (await client.get("/api/me/applications", headers=CANDIDATE)).json()["items"]

    assert item["status"] == "Reviewed"


async def test_setting_the_current_status_changes_nothing(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    application = await apply(client)

    response = await client.patch(
        f"/api/applications/{application['id']}/status",
        json={"status": "Submitted"},
        headers=EMPLOYER,
    )

    assert response.status_code == 200
    assert response.json()["updated_at"] == application["updated_at"]


async def test_only_the_job_owner_updates_statuses(
    client: httpx.AsyncClient,
    replication: Replication,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    application = await apply(client)
    path = f"/api/applications/{application['id']}/status"

    applicant = await client.patch(path, json={"status": "Reviewed"}, headers=CANDIDATE)
    other_candidate = await client.patch(path, json={"status": "Reviewed"}, headers=OTHER_CANDIDATE)
    other_employer = await client.patch(path, json={"status": "Reviewed"}, headers=OTHER_EMPLOYER)
    anonymous = await client.patch(path, json={"status": "Reviewed"})

    assert applicant.status_code == 403
    assert other_candidate.status_code == 403
    assert other_employer.status_code == 403
    assert other_employer.json() == {
        "detail": "You can only review applications to your own job postings."
    }
    assert anonymous.status_code == 401
    [row] = await stored(session_factory)
    assert row.status == "Submitted"


async def test_updating_an_unknown_application_returns_404(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    response = await client.patch(
        "/api/applications/4242/status", json={"status": "Reviewed"}, headers=EMPLOYER
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Application not found."}


@pytest.mark.parametrize(
    "payload",
    [{}, {"status": None}, {"status": "Accepted"}, {"status": "reviewed"}, {"status": 1}],
)
async def test_invalid_statuses_are_rejected(
    client: httpx.AsyncClient, replication: Replication, payload: dict[str, Any]
) -> None:
    application = await apply(client)

    response = await client.patch(
        f"/api/applications/{application['id']}/status", json=payload, headers=EMPLOYER
    )

    assert response.status_code == 422


@pytest.mark.parametrize("application_id", ["0", "-5", "abc", str(2**63)])
async def test_invalid_application_ids_are_rejected(
    client: httpx.AsyncClient, replication: Replication, application_id: str
) -> None:
    response = await client.patch(
        f"/api/applications/{application_id}/status",
        json={"status": "Reviewed"},
        headers=EMPLOYER,
    )

    assert response.status_code == 422


async def test_applications_cannot_be_deleted_or_replaced(
    client: httpx.AsyncClient, replication: Replication
) -> None:
    application = await apply(client)

    delete = await client.delete(f"/api/applications/{application['id']}", headers=EMPLOYER)
    put = await client.put(
        f"/api/applications/{application['id']}/status",
        json={"status": "Reviewed"},
        headers=EMPLOYER,
    )

    assert delete.status_code in (404, 405)
    assert put.status_code == 405


# --- Database outage ------------------------------------------------------------------------


async def test_database_outage_returns_503(tmp_path: Path) -> None:
    unreachable = f"sqlite+aiosqlite:///{tmp_path / 'missing-dir' / 'db.sqlite'}"
    settings = Settings(database_url=unreachable, events_enabled=False, jwt_public_key=PUBLIC_KEY)

    async with running_client(create_app(settings)) as client:
        submit = await client.post(
            f"/api/jobs/{JOB_ID}/applications",
            json={"cover_letter": COVER_LETTER},
            headers=CANDIDATE,
        )
        own = await client.get("/api/me/applications", headers=CANDIDATE)

    assert submit.status_code == 503
    assert own.status_code == 503
    assert own.json() == {"detail": "The service is temporarily unavailable."}
