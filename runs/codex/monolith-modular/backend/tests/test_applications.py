from contextlib import contextmanager
from datetime import UTC, datetime
from unittest.mock import ANY, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from applications import repository
from applications.types import Application, Status
from identity.public import User, current_user
from jobs.types import Job
from jobs.types import Status as JobStatus
from main import app
from shared.pagination import Page, Pagination

LETTER = "I would like to help the team build better services."
BODY = {"cover_letter": LETTER}
NOW = datetime.now(UTC)
ENTRY = Application(
    id=4,
    candidate_id=5,
    job_id=6,
    cover_letter=LETTER,
    resume_url=None,
    status=Status.SUBMITTED,
    created_at=NOW,
    updated_at=NOW,
)
JOB = Job(
    id=6,
    employer_id=7,
    title="Service designer",
    company_name="Studio",
    location="Modena",
    description=LETTER,
    work_mode="Remote",
    employment_type="Full-time",
    status=JobStatus.CLOSED,
    created_at=NOW,
    updated_at=NOW,
)
LIST = Page[Application](items=[ENTRY], total=1, page=1, page_size=10)


@contextmanager
def as_user(role, user_id=5):
    app.dependency_overrides[current_user] = lambda: User(
        id=user_id, role=role, email="a@example.test"
    )
    try:
        yield
    finally:
        del app.dependency_overrides[current_user]


@pytest.fixture
def client():
    with TestClient(app) as client:
        yield client


@pytest.mark.parametrize(
    ("method", "path", "body", "wrong_role"),
    [
        ("POST", "/api/jobs/6/applications", BODY, "Employer"),
        ("GET", "/api/me/applications", None, "Employer"),
        ("GET", "/api/jobs/6/applications", None, "Candidate"),
        ("PATCH", "/api/applications/4/status", {"status": "Reviewed"}, "Candidate"),
    ],
)
def test_authentication_and_role(client, method, path, body, wrong_role):
    assert client.request(method, path, json=body).status_code == 401
    with as_user(wrong_role):
        assert client.request(method, path, json=body).status_code == 403


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"cover_letter": " " * 20},
        {"cover_letter": "x" * 19},
        {"cover_letter": "x" * 1001},
        {"cover_letter": None},
        {"cover_letter": "x" * 20 + "\x00"},
        BODY | {"candidate_id": 8},
        BODY | {"status": "Reviewed"},
    ],
)
def test_invalid_submission(client, body):
    with as_user("Candidate"), patch("applications.service.connect") as connect:
        assert client.post("/api/jobs/6/applications", json=body).status_code == 422
        connect.assert_not_called()


@pytest.mark.parametrize(
    "url",
    [
        "",
        "/resume",
        "//host/path",
        "example.org/cv",
        "http:abc",
        "https:///lost",
        "javascript:alert(1)",
        "ftp://files.test/doc",
        "https://[bad",
        "https://host:99999",
        "http://host/white space",
        "https://host/%GG",
    ],
)
def test_invalid_resume(client, url):
    with as_user("Candidate"):
        assert (
            client.post(
                "/api/jobs/6/applications", json=BODY | {"resume_url": url}
            ).status_code
            == 422
        )


@pytest.mark.parametrize(
    "fields",
    [
        {},
        {"resume_url": None},
        {"resume_url": "https://cv.example/a%20b.pdf?q=one#bio"},
        {"resume_url": "http://example.test"},
    ],
)
def test_submit_checks_and_inserts_in_same_transaction(client, fields):
    with (
        as_user("Candidate"),
        patch("applications.service.connect") as connect,
        patch(
            "jobs.repository.locked_status", return_value=JobStatus.PUBLISHED
        ) as locked,
        patch.object(
            repository, "insert", return_value=ENTRY.model_copy(update=fields)
        ) as insert,
    ):
        result = client.post("/api/jobs/6/applications", json=BODY | fields)
        assert result.status_code == 201
        assert result.json() == ENTRY.model_dump(mode="json") | fields
        transaction = connect.return_value.__enter__.return_value
        locked.assert_called_once_with(6, transaction)
        insert.assert_called_once_with(transaction, 6, 5, ANY)
        assert insert.call_args.args[-1].resume_url == fields.get("resume_url")


@pytest.mark.parametrize(("job_status", "code"), [(None, 404), (JobStatus.CLOSED, 409)])
def test_job_must_be_open(client, job_status, code):
    with (
        as_user("Candidate"),
        patch("applications.service.connect"),
        patch("jobs.repository.locked_status", return_value=job_status),
        patch.object(repository, "insert") as insert,
    ):
        assert client.post("/api/jobs/6/applications", json=BODY).status_code == code
        insert.assert_not_called()


def test_duplicate_is_a_conflict(client):
    with (
        as_user("Candidate"),
        patch("applications.service.connect"),
        patch("jobs.repository.locked_status", return_value=JobStatus.PUBLISHED),
        patch.object(repository, "insert", return_value=None),
    ):
        assert client.post("/api/jobs/6/applications", json=BODY).status_code == 409


def test_tracking_scope_from_identity_and_title_survives_closure(client):
    with (
        as_user("Candidate"),
        patch.object(repository, "for_candidate", return_value=LIST) as listing,
        patch("applications.service.job_titles", return_value={6: JOB.title}) as titles,
    ):
        result = client.get("/api/me/applications?candidate_id=999")
        assert result.status_code == 200
        assert result.json() == LIST.model_dump(mode="json") | {
            "items": [ENTRY.model_dump(mode="json") | {"job_title": JOB.title}]
        }
        listing.assert_called_once_with(5, Pagination())
        titles.assert_called_once_with({6})


def test_owner_can_review_closed_job(client):
    with (
        as_user("Employer", 7),
        patch("jobs.repository.get", return_value=JOB),
        patch.object(repository, "for_job", return_value=LIST) as listing,
        patch(
            "applications.service.user_emails",
            return_value={5: "applicant@example.test"},
        ),
    ):
        result = client.get("/api/jobs/6/applications")
        assert result.status_code == 200
        assert result.json()["items"] == [
            ENTRY.model_dump(mode="json")
            | {"candidate_email": "applicant@example.test"}
        ]
        assert result.json()["job_title"] == JOB.title
        listing.assert_called_once_with(6, Pagination())


@pytest.mark.parametrize("status", list(Status))
def test_owner_status_changes(client, status):
    with (
        as_user("Employer", 7),
        patch("jobs.repository.get", return_value=JOB),
        patch.object(repository, "job_for_application", return_value=6),
        patch.object(
            repository,
            "update_status",
            return_value=ENTRY.model_copy(update={"status": status}),
        ) as update,
    ):
        response = client.patch(
            "/api/applications/4/status", json={"status": status.value}
        )
        assert response.status_code == 200 and response.json()["status"] == status.value
        update.assert_called_once_with(4, 6, status)


def test_another_owner_cannot_read_or_write(client):
    with (
        as_user("Employer", 9),
        patch("jobs.repository.get", return_value=JOB),
        patch.object(repository, "job_for_application", return_value=6),
        patch.object(repository, "for_job") as listing,
        patch.object(repository, "update_status") as update,
    ):
        assert client.get("/api/jobs/6/applications").status_code == 403
        assert (
            client.patch(
                "/api/applications/4/status", json={"status": "Rejected"}
            ).status_code
            == 403
        )
        listing.assert_not_called()
        update.assert_not_called()


def test_missing_resources(client):
    with (
        as_user("Employer", 7),
        patch("jobs.repository.get", return_value=None),
        patch.object(repository, "job_for_application", return_value=None),
    ):
        assert client.get("/api/jobs/77/applications").status_code == 404
        assert (
            client.patch(
                "/api/applications/99/status", json={"status": "Submitted"}
            ).status_code
            == 404
        )


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"status": None},
        {"status": "Interviewing"},
        {"status": "Reviewed", "job_id": 88},
    ],
)
def test_invalid_patch(client, body):
    with as_user("Employer"):
        assert client.patch("/api/applications/4/status", json=body).status_code == 422


@pytest.mark.parametrize(
    ("path", "role"),
    [("/api/me/applications", "Candidate"), ("/api/jobs/6/applications", "Employer")],
)
def test_invalid_pagination(client, path, role):
    with as_user(role):
        assert client.get(path, params={"page": 0}).status_code == 422
        assert client.get(path, params={"page_size": -1}).status_code == 422


@pytest.mark.parametrize(
    ("load", "scope"),
    [(repository.for_candidate, "candidate_id"), (repository.for_job, "job_id")],
)
def test_page_scope_and_stable_order(load, scope):
    with patch.object(repository, "connect") as connect:
        db = connect.return_value.__enter__.return_value
        count = MagicMock()
        count.fetchone.return_value = {"total": 3}
        db.execute.side_effect = [None, count, [ENTRY.model_dump()]]
        result = load(7, Pagination(page=2, page_size=2))
        assert result.total == 3 and result.items == [ENTRY]
        count_query, args = db.execute.call_args_list[1].args
        page_query, page_args = db.execute.call_args_list[2].args
        assert f'WHERE "{scope}" = %s' in count_query.as_string() and args == (7,)
        assert (
            f'WHERE "{scope}" = %s ORDER BY created_at DESC, id DESC'
            in page_query.as_string()
        )
        assert page_args == (7, 2, 2)


@pytest.mark.parametrize("length", [20, 1000])
def test_submission_lock_and_unique_insert_at_letter_limits(client, length):
    text = "x" * length
    with as_user("Candidate"), patch("applications.service.connect") as connect:
        transaction = connect.return_value.__enter__.return_value
        status_query = MagicMock()
        status_query.fetchone.return_value = {"status": "Published"}
        insert_query = MagicMock()
        insert_query.fetchone.return_value = ENTRY.model_dump() | {"cover_letter": text}
        transaction.execute.side_effect = [status_query, insert_query]
        result = client.post("/api/jobs/6/applications", json={"cover_letter": text})
    assert result.status_code == 201 and result.json()["cover_letter"] == text
    lookup, insert = transaction.execute.call_args_list
    assert "FOR SHARE" in lookup.args[0] and lookup.args[1] == (6,)
    assert "ON CONFLICT (job_id, candidate_id) DO NOTHING" in insert.args[0]
    assert insert.args[1] == (6, 5, text, None)
