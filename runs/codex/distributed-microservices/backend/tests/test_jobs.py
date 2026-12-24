from contextlib import nullcontext
from datetime import UTC, datetime
from unittest.mock import MagicMock, Mock
from uuid import uuid4

import pytest

from jobs import repository
from jobs.main import app
from jobs.models import JobPage, Pagination, Search, StoredJob
from shared.access import Principal, Role, current_principal

OWNER = uuid4()
FIELDS = {
    "title": "Design engineer",
    "company_name": "Studio",
    "description": "Design and build accessible web interfaces.",
    "location": "Rome",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}


@pytest.fixture
def job():
    now = datetime.now(UTC)
    return StoredJob(
        **FIELDS,
        id=uuid4(),
        employer_id=OWNER,
        status="Published",
        revision=1,
        created_at=now,
        updated_at=now,
    )


@pytest.fixture
def employer():
    app.dependency_overrides[current_principal] = lambda: Principal(
        OWNER, Role.EMPLOYER
    )
    yield
    app.dependency_overrides.clear()


@pytest.fixture
def db(monkeypatch):
    connection = MagicMock()
    monkeypatch.setattr(repository, "connect", lambda: nullcontext(connection))
    return connection


@pytest.mark.anyio
async def test_create_and_event_share_transaction(
    asgi_client, job, employer, db, monkeypatch
):
    insert = Mock(return_value=job)
    enqueue = Mock()
    monkeypatch.setattr(repository, "insert", insert)
    monkeypatch.setattr(repository, "enqueue", enqueue)
    async with asgi_client(app) as client:
        response = await client.post("/api/jobs", json=FIELDS)
    assert response.status_code == 201
    assert response.json() == job.model_dump(mode="json", exclude={"revision"})
    assert insert.call_args.args[:2] == (db, OWNER)
    connection, event = enqueue.call_args.args
    assert connection is db
    assert (event.name, event.revision, event.job.id) == ("job.created", 1, job.id)


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("changes", "kind"),
    [({"status": "Closed"}, "job.closed"), ({"title": "Lead designer"}, "job.updated")],
)
async def test_edit_locks_row_and_emits_full_snapshot(
    asgi_client, job, changes, kind, employer, db, monkeypatch
):
    find = Mock(return_value=job)
    update = Mock(return_value=job.model_copy(update={**changes, "revision": 2}))
    enqueue = Mock()
    monkeypatch.setattr(repository, "find", find)
    monkeypatch.setattr(repository, "update", update)
    monkeypatch.setattr(repository, "enqueue", enqueue)
    async with asgi_client(app) as client:
        response = await client.patch(f"/api/jobs/{job.id}", json=changes)
    assert response.status_code == 200
    find.assert_called_once_with(db, job.id, lock=True)
    update.assert_called_once_with(db, job.id, changes)
    conn, event = enqueue.call_args.args
    assert conn is db and event.name == kind and event.revision == 2
    assert event.model_dump(mode="json")["job"] == response.json()


@pytest.mark.anyio
async def test_other_owner_missing_job_and_repeated_patch(
    asgi_client, job, employer, db, monkeypatch
):
    monkeypatch.setattr(
        repository,
        "find",
        Mock(side_effect=[job.model_copy(update={"employer_id": uuid4()}), None, job]),
    )
    update = Mock()
    enqueue = Mock()
    monkeypatch.setattr(repository, "update", update)
    monkeypatch.setattr(repository, "enqueue", enqueue)
    async with asgi_client(app) as client:
        for expected in [403, 404, 200]:
            result = await client.patch(
                f"/api/jobs/{job.id}", json={"title": job.title}
            )
            assert result.status_code == expected
    update.assert_not_called()
    enqueue.assert_not_called()


@pytest.mark.anyio
async def test_public_detail_hides_closed_jobs(asgi_client, job, db, monkeypatch):
    monkeypatch.setattr(
        repository,
        "find",
        Mock(side_effect=[job, job.model_copy(update={"status": "Closed"}), None]),
    )
    async with asgi_client(app) as client:
        for expected in (200, 404, 404):
            assert (await client.get(f"/api/jobs/{job.id}")).status_code == expected


@pytest.mark.anyio
@pytest.mark.parametrize(
    "fields",
    [
        {"title": " ab "},
        {"title": "a" * 121},
        {"description": "a" * 29},
        {"description": "a" * 5001},
        {"company_name": " "},
        {"company_name": "a" * 101},
        {"location": "X"},
        {"location": "a" * 101},
        {"work_mode": "remote"},
        {"employment_type": "Contract"},
        {"employer_id": str(uuid4())},
        {"title": "ab\x00cd"},
    ],
)
async def test_creation_validation(asgi_client, employer, fields):
    async with asgi_client(app) as client:
        assert (
            await client.post("/api/jobs", json={**FIELDS, **fields})
        ).status_code == 422


@pytest.mark.anyio
async def test_validation_does_not_echo_unexpected_credentials(asgi_client, employer):
    async with asgi_client(app) as client:
        response = await client.post(
            "/api/jobs", json={**FIELDS, "password": "private-test-value"}
        )
    assert response.status_code == 422
    assert "private-test-value" not in response.text


@pytest.mark.anyio
@pytest.mark.parametrize(
    "patch",
    [
        {},
        {"status": "Hidden"},
        {"employer_id": str(OWNER)},
        {"title": None},
        {"description": "short"},
    ],
)
async def test_patch_validation(asgi_client, employer, patch):
    async with asgi_client(app) as client:
        assert (
            await client.patch(f"/api/jobs/{uuid4()}", json=patch)
        ).status_code == 422


@pytest.mark.anyio
@pytest.mark.parametrize(
    "query",
    [
        "page=0",
        "page_size=-1",
        "page=abc",
        "work_mode=invalid",
        "employment_type=invalid",
    ],
)
async def test_search_validation(asgi_client, query):
    async with asgi_client(app) as client:
        assert (await client.get("/api/jobs?" + query)).status_code == 422


@pytest.mark.anyio
async def test_lists_default_pagination_and_scope(asgi_client, employer, monkeypatch):
    result = JobPage(items=[], total=0)
    search = Mock(return_value=result)
    owned = Mock(return_value=result)
    monkeypatch.setattr(repository, "search", search)
    monkeypatch.setattr(repository, "owned", owned)
    async with asgi_client(app) as client:
        public = await client.get("/api/jobs")
        assert public.json() == {"items": [], "total": 0, "page": 1, "page_size": 10}
        assert (
            await client.get("/api/employer/jobs?employer_id=other")
        ).status_code == 200
    search.assert_called_once_with(Search())
    owned.assert_called_once_with(OWNER, Pagination())


def test_search_binds_all_filters_and_uses_stable_order(db, job):
    db.execute.return_value.fetchone.return_value = {"total": 3}
    db.execute.return_value.fetchall.return_value = [job.model_dump()]
    result = repository.search(
        Search(
            q="50%_",
            location="ROME",
            work_mode="Remote",
            employment_type="Internship",
            page=2,
            page_size=1,
        )
    )
    count_query, query = db.execute.call_args_list[-2:]
    for call in (count_query, query):
        assert "status = 'Published'" in call.args[0]
        assert (
            "strpos(lower(company_name)" in call.args[0]
            and "strpos(lower(title)" in call.args[0]
        )
        assert "strpos(lower(location)" in call.args[0]
        assert call.args[1][:5] == ["50%_", "50%_", "ROME", "Remote", "Internship"]
    assert "ORDER BY created_at DESC, id DESC" in query.args[0]
    assert query.args[1][-2:] == [1, 1]
    assert result.total == 3 and result.items[0].id == job.id


def test_out_of_range_page_retains_total(db):
    db.execute.return_value.fetchone.return_value = {"total": 3}
    result = repository.owned(OWNER, Pagination(page=4))
    assert result.total == 3 and result.items == []
    db.execute.return_value.fetchall.assert_not_called()


@pytest.mark.parametrize(
    ("role", "same_owner", "visible"),
    [
        (Role.EMPLOYER, True, True),
        (Role.EMPLOYER, False, False),
        (Role.CANDIDATE, False, False),
    ],
)
def test_closed_detail_visibility(job, role, same_owner, visible, db, monkeypatch):
    from fastapi import HTTPException

    from jobs import service

    closed = job.model_copy(update={"status": "Closed"})
    monkeypatch.setattr(repository, "find", Mock(return_value=closed))
    viewer = Principal(OWNER if same_owner else uuid4(), role)
    if visible:
        assert service.detail(job.id, viewer) == closed
    else:
        with pytest.raises(HTTPException) as error:
            service.detail(job.id, viewer)
        assert error.value.status_code == 404
