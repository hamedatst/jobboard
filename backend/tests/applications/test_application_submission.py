"""Application submission and duplicate prevention.

SRS: "Application submission", "Application resources", data model constraints.
"""

from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from applications.domain import ApplicationSubmission, DuplicateApplicationError
from applications.repository import ApplicationRepository
from tests.support import COVER_LETTER, ApplicationDesk, JobBoard, application_payload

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


def apply_url(job_id: int | str) -> str:
    return f"/api/jobs/{job_id}/applications"


@pytest.fixture
def job(employer: dict[str, str], job_board: JobBoard) -> dict[str, Any]:
    """A published job of ``employer``."""
    return job_board.create(employer)


def count_applications(engine: Engine) -> int:
    with engine.connect() as connection:
        return int(connection.execute(text("SELECT count(*) FROM applications")).scalar_one())


# --- Successful submission ---------------------------------------------------------


def test_candidate_applies_for_a_published_job(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any]
) -> None:
    candidate_id = client.get("/api/auth/me", headers=candidate).json()["id"]

    response = client.post(apply_url(job["id"]), json=application_payload(), headers=candidate)

    assert response.status_code == 201
    body = response.json()
    assert set(body) == APPLICATION_FIELDS
    assert body["job_id"] == job["id"]
    assert body["candidate_id"] == candidate_id
    assert body["cover_letter"] == COVER_LETTER
    assert body["resume_url"] == "https://example.com/cv.pdf"
    assert body["status"] == "Submitted"
    assert datetime.fromisoformat(body["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(body["updated_at"]).tzinfo is not None


def test_application_is_stored(
    client: TestClient,
    candidate: dict[str, str],
    job: dict[str, Any],
    application_desk: ApplicationDesk,
    engine: Engine,
) -> None:
    application = application_desk.submit(candidate, job["id"])

    with engine.connect() as connection:
        row = connection.execute(
            text("SELECT job_id, cover_letter, status FROM applications WHERE id = :id"),
            {"id": application["id"]},
        ).one()
    assert tuple(row) == (job["id"], COVER_LETTER, "Submitted")


@pytest.mark.parametrize("resume", [{"resume_url": None}, {}])
def test_resume_url_is_optional(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any], resume: dict[str, Any]
) -> None:
    response = client.post(
        apply_url(job["id"]), json={"cover_letter": COVER_LETTER, **resume}, headers=candidate
    )

    assert response.status_code == 201
    assert response.json()["resume_url"] is None


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com/cv",
        "https://example.com",
        "https://cv.example.org/people/ada-lovelace?format=pdf#page=2",
        "http://localhost:8080/resume.pdf",
        "HTTPS://Example.com/CV.pdf",
        "https://example.com/" + "a" * 2000,
    ],
)
def test_valid_resume_urls_are_stored_as_given(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any], url: str
) -> None:
    response = client.post(
        apply_url(job["id"]), json=application_payload(resume_url=f"  {url} "), headers=candidate
    )

    assert response.status_code == 201
    assert response.json()["resume_url"] == url


def test_cover_letter_is_trimmed(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any]
) -> None:
    response = client.post(
        apply_url(job["id"]),
        json=application_payload(cover_letter=f"\n  {COVER_LETTER}  \n"),
        headers=candidate,
    )

    assert response.json()["cover_letter"] == COVER_LETTER


def test_server_controlled_fields_cannot_be_set(
    client: TestClient,
    candidate: dict[str, str],
    other_candidate: dict[str, str],
    job: dict[str, Any],
) -> None:
    other_id = client.get("/api/auth/me", headers=other_candidate).json()["id"]

    response = client.post(
        apply_url(job["id"]),
        json=application_payload(status="Reviewed", candidate_id=other_id, job_id=999, id=42),
        headers=candidate,
    )

    body = response.json()
    assert response.status_code == 201
    assert body["status"] == "Submitted"
    assert body["candidate_id"] != other_id
    assert body["job_id"] == job["id"]
    assert body["id"] != 42


# --- Validation ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("length", "status_code"), [(19, 422), (20, 201), (1000, 201), (1001, 422)]
)
def test_cover_letter_length_is_validated_at_the_boundaries(
    client: TestClient,
    candidate: dict[str, str],
    job: dict[str, Any],
    length: int,
    status_code: int,
) -> None:
    # Surrounding whitespace does not count towards the length.
    response = client.post(
        apply_url(job["id"]),
        json=application_payload(cover_letter=f"  {'x' * length}  "),
        headers=candidate,
    )

    assert response.status_code == status_code
    if status_code == 422:
        assert response.json()["detail"][0]["loc"] == ["body", "cover_letter"]


@pytest.mark.parametrize(
    "payload",
    [
        {"resume_url": "https://example.com/cv.pdf"},
        {"cover_letter": None},
        {"cover_letter": "   " * 10},
        {"cover_letter": 12345678901234567890},
    ],
)
def test_cover_letter_is_required(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any], payload: dict[str, Any]
) -> None:
    response = client.post(apply_url(job["id"]), json=payload, headers=candidate)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "cover_letter"]


@pytest.mark.parametrize(
    "url",
    [
        "",
        "   ",
        "not a url",
        "example.com/cv.pdf",
        "//example.com/cv.pdf",
        "/cv.pdf",
        "ftp://example.com/cv.pdf",
        "mailto:ada@example.com",
        "javascript:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "https://",
        "http:example.com/cv.pdf",
        "https:/example.com/cv.pdf",
        "https:\\\\example.com\\cv.pdf",
        "https://exa mple.com/cv",
        "https://example.com/my cv.pdf",
        "https://example.com/" + "a" * 2048,
        42,
    ],
)
def test_invalid_resume_urls_are_rejected(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any], url: object
) -> None:
    response = client.post(
        apply_url(job["id"]), json=application_payload(resume_url=url), headers=candidate
    )

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert [error["loc"] for error in detail] == [["body", "resume_url"]]


def test_validation_errors_do_not_echo_the_submitted_text(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any]
) -> None:
    response = client.post(
        apply_url(job["id"]),
        json={"cover_letter": "secret-short", "resume_url": "secret-url"},
        headers=candidate,
    )

    assert response.status_code == 422
    assert "secret" not in response.text


def test_invalid_submission_is_not_stored(
    client: TestClient, candidate: dict[str, str], job: dict[str, Any], engine: Engine
) -> None:
    client.post(apply_url(job["id"]), json={"cover_letter": "Too short"}, headers=candidate)

    assert count_applications(engine) == 0


# --- Duplicate prevention ------------------------------------------------------------


def test_a_candidate_cannot_apply_twice_for_the_same_job(
    client: TestClient,
    candidate: dict[str, str],
    job: dict[str, Any],
    application_desk: ApplicationDesk,
    engine: Engine,
) -> None:
    application_desk.submit(candidate, job["id"])

    response = client.post(
        apply_url(job["id"]),
        json=application_payload(cover_letter="A completely different cover letter text."),
        headers=candidate,
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "You have already applied for this job."}
    assert count_applications(engine) == 1


def test_duplicates_are_rejected_even_after_review_or_with_an_invalid_body(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job: dict[str, Any],
    application_desk: ApplicationDesk,
) -> None:
    application = application_desk.submit(candidate, job["id"])
    application_desk.set_status(employer, application["id"], "Rejected")

    assert client.post(apply_url(job["id"]), json={}, headers=candidate).status_code == 409


def test_other_candidates_and_other_jobs_are_independent(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    other_candidate: dict[str, str],
    job: dict[str, Any],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    second_job = job_board.create(employer, title="Frontend Developer")

    application_desk.submit(candidate, job["id"])
    application_desk.submit(other_candidate, job["id"])
    application_desk.submit(candidate, second_job["id"])


def test_the_database_rejects_duplicate_applications(
    client: TestClient,
    candidate: dict[str, str],
    job: dict[str, Any],
    application_desk: ApplicationDesk,
    engine: Engine,
) -> None:
    application = application_desk.submit(candidate, job["id"])

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO applications (job_id, candidate_id, cover_letter, status) "
                "VALUES (:job_id, :candidate_id, :cover_letter, 'Submitted')"
            ),
            {
                "job_id": job["id"],
                "candidate_id": application["candidate_id"],
                "cover_letter": COVER_LETTER,
            },
        )


def test_a_concurrent_duplicate_is_reported_as_a_conflict(
    client: TestClient,
    candidate: dict[str, str],
    job: dict[str, Any],
    application_desk: ApplicationDesk,
    engine: Engine,
) -> None:
    """The unique constraint also covers requests that pass the duplicate check together."""
    application = application_desk.submit(candidate, job["id"])

    with Session(engine) as session:
        repository = ApplicationRepository(session)
        with pytest.raises(DuplicateApplicationError):
            repository.add(
                job["id"], application["candidate_id"], ApplicationSubmission(COVER_LETTER)
            )
    assert count_applications(engine) == 1


# --- Job state -------------------------------------------------------------------------


def test_closed_jobs_do_not_accept_applications(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job: dict[str, Any],
    job_board: JobBoard,
    engine: Engine,
) -> None:
    job_board.close(employer, job["id"])

    response = client.post(apply_url(job["id"]), json=application_payload(), headers=candidate)

    assert response.status_code == 409
    assert response.json() == {"detail": "This job is closed and no longer accepts applications."}
    assert count_applications(engine) == 0


def test_closed_jobs_are_reported_before_input_is_validated(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job: dict[str, Any],
    job_board: JobBoard,
) -> None:
    job_board.close(employer, job["id"])

    response = client.post(apply_url(job["id"]), json={"cover_letter": ""}, headers=candidate)

    assert response.status_code == 409


def test_a_reopened_job_accepts_applications_again(
    client: TestClient,
    employer: dict[str, str],
    candidate: dict[str, str],
    job: dict[str, Any],
    job_board: JobBoard,
    application_desk: ApplicationDesk,
) -> None:
    job_board.close(employer, job["id"])
    job_board.update(employer, job["id"], status="Published")

    assert application_desk.submit(candidate, job["id"])["status"] == "Submitted"


@pytest.mark.parametrize("job_id", [999, 0, -1, 2**31, 10**30])
def test_applying_for_a_missing_job_returns_404(
    client: TestClient, candidate: dict[str, str], job_id: int
) -> None:
    response = client.post(apply_url(job_id), json=application_payload(), headers=candidate)

    assert response.status_code == 404
    assert response.json() == {"detail": "The job posting was not found."}


def test_non_numeric_job_ids_are_invalid_input(
    client: TestClient, candidate: dict[str, str]
) -> None:
    response = client.post(apply_url("abc"), json=application_payload(), headers=candidate)

    assert response.status_code == 422


# --- Authorization -----------------------------------------------------------------------


@pytest.mark.parametrize("body", [application_payload(), {}, {"cover_letter": "short"}])
def test_employers_cannot_apply(
    client: TestClient,
    employer: dict[str, str],
    job: dict[str, Any],
    engine: Engine,
    body: dict[str, Any],
) -> None:
    response = client.post(apply_url(job["id"]), json=body, headers=employer)

    assert response.status_code == 403
    assert response.json() == {
        "detail": "Only candidate accounts can apply for jobs and track applications."
    }
    assert count_applications(engine) == 0


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Bearer not-a-token"}, {"Authorization": "Basic abc"}],
)
def test_applying_requires_authentication(
    client: TestClient, job: dict[str, Any], engine: Engine, headers: dict[str, str]
) -> None:
    response = client.post(apply_url(job["id"]), json=application_payload(), headers=headers)

    assert response.status_code == 401
    assert count_applications(engine) == 0


# --- Database integrity ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("job_id", "candidate_id", "status"),
    [
        (999, None, "Submitted"),  # unknown job
        (None, 999, "Submitted"),  # unknown candidate
        (None, None, "Accepted"),  # unknown status
    ],
)
def test_the_database_enforces_references_and_statuses(
    client: TestClient,
    candidate: dict[str, str],
    job: dict[str, Any],
    engine: Engine,
    job_id: int | None,
    candidate_id: int | None,
    status: str,
) -> None:
    own_id = client.get("/api/auth/me", headers=candidate).json()["id"]

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO applications (job_id, candidate_id, cover_letter, status) "
                "VALUES (:job_id, :candidate_id, :cover_letter, :status)"
            ),
            {
                "job_id": job_id or job["id"],
                "candidate_id": candidate_id or own_id,
                "cover_letter": COVER_LETTER,
                "status": status,
            },
        )
