from contextlib import nullcontext
from datetime import UTC, datetime
from unittest.mock import MagicMock, Mock
from uuid import uuid4

import pytest

from applications import repository
from applications.main import app
from shared.access import Principal, Role, current_principal
from shared.pagination import Pagination

JOB = uuid4()
CANDIDATE = uuid4()
OWNER = uuid4()
APP = uuid4()
LETTER = "I have experience developing accessible interfaces."
SUBMIT = f"/api/jobs/{JOB}/applications"
TRACK = "/api/me/applications"
UPDATE = f"/api/applications/{APP}/status"
NOW = datetime.now(UTC)
ROW = {
    "id": APP,
    "candidate_id": CANDIDATE,
    "job_id": JOB,
    "cover_letter": LETTER,
    "resume_url": None,
    "status": "Submitted",
    "created_at": NOW,
    "updated_at": NOW,
}


@pytest.fixture
def principal():
    def assume(role):
        user_id = CANDIDATE if role == Role.CANDIDATE else OWNER
        app.dependency_overrides[current_principal] = lambda: Principal(user_id, role)

    yield assume
    app.dependency_overrides.clear()


@pytest.fixture
def db(monkeypatch):
    connection = MagicMock()
    monkeypatch.setattr(repository, "connect", lambda: nullcontext(connection))
    return connection


@pytest.mark.anyio
@pytest.mark.parametrize(
    "resume", [None, "https://example.test/work", "http://example.test:8080/a.pdf?x=3"]
)
async def test_submit_binds_authenticated_candidate_and_waits_for_current_job(
    asgi_client, principal, monkeypatch, db, resume
):
    principal(Role.CANDIDATE)
    ready = Mock()
    find = Mock(return_value={"status": "Published"})
    insert = Mock(return_value={**ROW, "resume_url": resume})
    monkeypatch.setattr(repository, "await_projection", ready)
    monkeypatch.setattr(repository, "job", find)
    monkeypatch.setattr(repository, "insert", insert)
    async with asgi_client(app) as client:
        response = await client.post(
            SUBMIT, json={"cover_letter": "  " + LETTER + " ", "resume_url": resume}
        )
    assert response.status_code == 201
    result = response.json()
    assert result["candidate_id"] == str(CANDIDATE) and result["status"] == "Submitted"
    assert result["resume_url"] == resume and set(result) == set(ROW)
    ready.assert_called_once_with(db, CANDIDATE)
    find.assert_called_once_with(db, JOB, lock=True)
    conn, job, candidate, details = insert.call_args.args
    assert (conn, job, candidate, details.cover_letter) == (db, JOB, CANDIDATE, LETTER)


@pytest.mark.anyio
@pytest.mark.parametrize(
    "invalid",
    [
        {"cover_letter": " " * 20},
        {"cover_letter": "x" * 19},
        {"cover_letter": "x" * 1001},
        {"cover_letter": "a" * 20 + "\x00"},
        {"resume_url": ""},
        {"resume_url": "resume.pdf"},
        {"resume_url": "https:example.test"},
        {"resume_url": "https:///resume.pdf"},
        {"resume_url": "http://"},
        {"resume_url": "ftp://site.test/a"},
        {"resume_url": "javascript:alert(1)"},
        {"resume_url": "https://example.test:wrong/a"},
        {"resume_url": "https://site.test/a b"},
        {"candidate_id": str(uuid4())},
        {"candidate_email": "other@example.test"},
        {"status": "Reviewed"},
        {"job_id": str(uuid4())},
    ],
)
async def test_invalid_submissions_are_rejected_before_storage(
    asgi_client, principal, invalid
):
    principal(Role.CANDIDATE)
    async with asgi_client(app) as client:
        result = await client.post(SUBMIT, json={"cover_letter": LETTER, **invalid})
    assert result.status_code == 422 and LETTER not in result.text


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("job", "error"),
    [(None, 404), ({"status": "Closed"}, 409), ({"status": "Published"}, 409)],
)
async def test_missing_closed_and_duplicate_submissions(
    asgi_client, principal, monkeypatch, db, job, error
):
    principal(Role.CANDIDATE)
    monkeypatch.setattr(repository, "await_projection", Mock())
    monkeypatch.setattr(repository, "job", Mock(return_value=job))
    insert = Mock(return_value=None)
    monkeypatch.setattr(repository, "insert", insert)
    async with asgi_client(app) as client:
        result = await client.post(SUBMIT, json={"cover_letter": LETTER})
    assert result.status_code == error
    assert insert.call_count == int(job == {"status": "Published"})


@pytest.mark.anyio
async def test_lagging_projection_cannot_accept_submissions(
    asgi_client, principal, monkeypatch, db
):
    principal(Role.CANDIDATE)
    monkeypatch.setattr(
        repository,
        "await_projection",
        Mock(side_effect=repository.ProjectionUnavailable),
    )
    insert = Mock()
    monkeypatch.setattr(repository, "insert", insert)
    async with asgi_client(app) as client:
        assert (
            await client.post(SUBMIT, json={"cover_letter": LETTER})
        ).status_code == 503
    insert.assert_not_called()


@pytest.mark.anyio
async def test_candidate_tracking_is_private_and_scoped(
    asgi_client, principal, monkeypatch, db
):
    principal(Role.CANDIDATE)
    tracked = Mock(
        return_value={
            "page": 2,
            "page_size": 1,
            "total": 2,
            "items": [
                {
                    **ROW,
                    "job_title": "Developer",
                    "candidate_email": "private@example.test",
                }
            ],
        }
    )
    monkeypatch.setattr(repository, "tracked", tracked)
    async with asgi_client(app) as client:
        result = await client.get(
            TRACK, params={"page": 2, "page_size": 1, "candidate_id": str(uuid4())}
        )
    tracked.assert_called_once_with(db, CANDIDATE, Pagination(page=2, page_size=1))
    assert (
        result.status_code == 200
        and result.headers["cache-control"] == "private, no-store"
    )
    assert result.json()["items"][0]["job_title"] == "Developer"
    assert "private@example.test" not in result.text


@pytest.mark.anyio
@pytest.mark.parametrize("status", ["Reviewed", "Rejected", "Submitted"])
async def test_owner_can_list_and_review_after_closure(
    asgi_client, principal, monkeypatch, db, status
):
    principal(Role.EMPLOYER)
    monkeypatch.setattr(
        repository,
        "job",
        Mock(
            return_value={
                "employer_id": OWNER,
                "status": "Closed",
                "title": "Developer",
            }
        ),
    )
    applicants = Mock(
        return_value={
            "page": 1,
            "page_size": 10,
            "total": 1,
            "items": [{**ROW, "candidate_email": "candidate@example.test"}],
        }
    )
    monkeypatch.setattr(repository, "applicants", applicants)
    monkeypatch.setattr(
        repository, "review_target", Mock(return_value={"employer_id": OWNER})
    )
    update = Mock(return_value={**ROW, "status": status})
    monkeypatch.setattr(repository, "update_status", update)
    async with asgi_client(app) as client:
        listed = await client.get(SUBMIT)
        changed = await client.patch(UPDATE, json={"status": status})
    assert listed.status_code == 200 and listed.json()["job_title"] == "Developer"
    assert listed.json()["items"][0]["candidate_email"] == "candidate@example.test"
    applicants.assert_called_once_with(db, JOB, Pagination())
    update.assert_called_once_with(db, APP, status)
    assert changed.status_code == 200 and changed.json()["status"] == status


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("target", "code"), [(None, 404), ({"employer_id": uuid4()}, 403)]
)
async def test_missing_or_unowned_resources(
    asgi_client, principal, monkeypatch, db, target, code
):
    principal(Role.EMPLOYER)
    monkeypatch.setattr(repository, "job", Mock(return_value=target))
    monkeypatch.setattr(repository, "await_projection", Mock())
    monkeypatch.setattr(repository, "review_target", Mock(return_value=target))
    read, write = Mock(), Mock()
    monkeypatch.setattr(repository, "applicants", read)
    monkeypatch.setattr(repository, "update_status", write)
    async with asgi_client(app) as client:
        assert (await client.get(SUBMIT)).status_code == code
        assert (
            await client.patch(UPDATE, json={"status": "Reviewed"})
        ).status_code == code
    read.assert_not_called()
    write.assert_not_called()


@pytest.mark.anyio
@pytest.mark.parametrize(
    "details",
    [
        {},
        {"status": "Hired"},
        {"status": None},
        {"status": "Reviewed", "job_id": str(JOB)},
    ],
)
async def test_invalid_review(asgi_client, principal, details):
    principal(Role.EMPLOYER)
    async with asgi_client(app) as client:
        assert (await client.patch(UPDATE, json=details)).status_code == 422


def test_projection_wait_uses_fresh_snapshots_and_is_bounded(monkeypatch, db):
    sleep = Mock()
    monkeypatch.setattr(repository, "sleep", sleep)
    db.execute.return_value.fetchone.side_effect = [{"ready": False}, {"ready": True}]
    repository.await_projection(db, CANDIDATE)
    sleep.assert_called_once()
    query, params = db.execute.call_args.args
    assert "through_time >= now()" in query and params == {"candidate": CANDIDATE}
    monkeypatch.setattr(repository, "monotonic", Mock(side_effect=[0, 3]))
    db.execute.return_value.fetchone.side_effect = [{"ready": False}]
    with pytest.raises(repository.ProjectionUnavailable):
        repository.await_projection(db, CANDIDATE)


@pytest.mark.parametrize("size", [20, 1000])
def test_inclusive_length_and_optional_resume(size):
    from applications.models import Submission

    submitted = Submission(cover_letter="x" * size)
    assert submitted.resume_url is None


@pytest.mark.parametrize(
    ("read", "scope", "identifier"),
    [
        (repository.tracked, "candidate_id", CANDIDATE),
        (repository.applicants, "job_id", JOB),
    ],
)
def test_retained_lists_use_scope_and_consistent_pagination(
    db, read, scope, identifier
):
    db.execute.return_value.fetchone.return_value = {"total": 3}
    db.execute.return_value.fetchall.return_value = [ROW]
    assert read(db, identifier, Pagination(page=2, page_size=1))["total"] == 3
    count, items = db.execute.call_args_list
    assert f"WHERE {scope} = %s" in count.args[0]
    assert f"WHERE a.{scope} = %s" in items.args[0] and "Published" not in items.args[0]
    assert "ORDER BY a.created_at DESC, a.id DESC" in items.args[0]
    assert items.args[1] == (identifier, 1, 1)


def test_submission_conflict_targets_database_unique_constraint(db):
    from pathlib import Path

    from applications.models import Submission

    repository.insert(db, JOB, CANDIDATE, Submission(cover_letter=LETTER))
    sql, values = db.execute.call_args.args
    schema = (Path(repository.__file__).with_name("schema.sql")).read_text()
    assert "UNIQUE (job_id, candidate_id)" in schema
    assert "ON CONFLICT (job_id, candidate_id) DO NOTHING" in sql
    assert "REFERENCES job_read_model (job_id) ON DELETE RESTRICT" in schema
    assert "REFERENCES candidate_read_model (candidate_id) ON DELETE RESTRICT" in schema
    assert values == (JOB, CANDIDATE, LETTER, None)
