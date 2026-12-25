from contextlib import contextmanager
from datetime import UTC, datetime
from unittest.mock import ANY, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from identity.public import Role, User, current_user
from jobs import repository
from jobs.types import Job, JobPage, Status
from main import app

FIELDS = {
    "title": "Product designer",
    "company_name": "A Studio",
    "description": "Work with the team to design better public services.",
    "location": "Ferrara",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}
NOW = datetime.now(UTC)
JOB = Job(
    **FIELDS, id=1, employer_id=7, status="Published", created_at=NOW, updated_at=NOW
)


@contextmanager
def as_user(role=Role.EMPLOYER, user_id=7):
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
    ("method", "path", "body"),
    [
        ("POST", "/api/jobs", FIELDS),
        ("PATCH", "/api/jobs/1", {"status": "Closed"}),
        ("GET", "/api/employer/jobs", None),
        ("GET", "/api/employer/jobs/1", None),
    ],
)
def test_role_guard(client, method, path, body):
    assert client.request(method, path, json=body).status_code == 401
    with as_user(Role.CANDIDATE):
        assert client.request(method, path, json=body).status_code == 403


@pytest.mark.parametrize(
    ("name", "invalid"),
    [
        ("title", " ab "),
        ("title", "a" * 121),
        ("company_name", " "),
        ("company_name", "a" * 101),
        ("location", "a"),
        ("location", "a" * 101),
        ("description", "a" * 29),
        ("description", "a" * 5001),
        ("work_mode", "Home"),
        ("employment_type", "Contract"),
        ("employer_id", 9),
        ("location", "place\x00name"),
    ],
)
def test_create_and_update_validation(client, name, invalid):
    with as_user(), patch("jobs.repository.connect") as connect:
        assert (
            client.post("/api/jobs", json=FIELDS | {name: invalid}).status_code == 422
        )
        assert client.patch("/api/jobs/1", json={name: invalid}).status_code == 422
    connect.assert_not_called()


@pytest.mark.parametrize(
    "body", [{}, {"status": "Archived"}, {"title": None}, {"updated_at": "yesterday"}]
)
def test_patch_requires_editable_values(client, body):
    with as_user():
        assert client.patch("/api/jobs/1", json=body).status_code == 422


def test_create_and_patch_contract(client):
    with as_user(), patch.object(repository, "create", return_value=JOB) as create:
        result = client.post("/api/jobs", json=FIELDS | {"location": " Ferrara "})
        assert result.status_code == 201
        assert result.json() == JOB.model_dump(mode="json")
        create.assert_called_once_with(7, ANY)
        assert create.call_args.args[1].location == "Ferrara"
        assert (
            client.post("/api/jobs", json=FIELDS | {"status": "Closed"}).status_code
            == 422
        )
    with (
        as_user(),
        patch.object(
            repository,
            "update",
            return_value=JOB.model_copy(update={"status": Status.CLOSED}),
        ) as update,
    ):
        result = client.patch("/api/jobs/1", json={"status": "Closed"})
        assert result.status_code == 200 and result.json()["status"] == "Closed"
        update.assert_called_once_with(1, 7, ANY)
        assert update.call_args.args[2].model_dump(exclude_unset=True) == {
            "status": "Closed"
        }


@pytest.mark.parametrize("exists", [True, False])
def test_edit_and_private_detail_reject_other_owner_or_missing(client, exists):
    with (
        as_user(user_id=99),
        patch.object(repository, "get", return_value=JOB if exists else None),
        patch.object(repository, "update", return_value=None) as update,
    ):
        expected = 403 if exists else 404
        assert client.get("/api/employer/jobs/1").status_code == expected
        assert (
            client.patch("/api/jobs/1", json={"title": "Another title"}).status_code
            == expected
        )
        update.assert_called_once_with(1, 99, ANY)


def test_closed_job_visible_only_in_owner_workflow(client):
    with patch.object(repository, "get", return_value=JOB):
        assert client.get("/api/jobs/1").json() == JOB.model_dump(mode="json")
    with patch.object(
        repository, "get", return_value=JOB.model_copy(update={"status": Status.CLOSED})
    ):
        assert client.get("/api/jobs/1").status_code == 404
        with as_user():
            assert client.get("/api/employer/jobs/1").json()["status"] == "Closed"
    with patch.object(repository, "get", return_value=None):
        assert client.get("/api/jobs/42").status_code == 404


@pytest.mark.parametrize(
    "params",
    [
        {"page": 0},
        {"page_size": -1},
        {"page": "nan"},
        {"page_size": "1.5"},
        {"work_mode": "remote"},
        {"employment_type": "invalid"},
    ],
)
def test_search_rejects_invalid_filters(client, params):
    assert client.get("/api/jobs", params=params).status_code == 422


def test_filtered_query_has_literal_matches_stable_order_and_matching_count(client):
    db = MagicMock()
    count = MagicMock()
    count.fetchone.return_value = {"total": 3}
    rows = MagicMock()
    rows.fetchall.return_value = [JOB.model_dump()]
    db.execute.side_effect = [None, count, rows]
    with patch.object(repository, "connect") as connect:
        connect.return_value.__enter__.return_value = db
        response = client.get(
            "/api/jobs",
            params={
                "q": "ST%_",
                "location": "FeR",
                "work_mode": "Hybrid",
                "employment_type": "Full-time",
                "page": 2,
                "page_size": 2,
            },
        )
    assert response.json() == {
        "items": [JOB.model_dump(mode="json")],
        "page": 2,
        "page_size": 2,
        "total": 3,
    }
    count_sql, count_params = db.execute.call_args_list[1].args
    page_sql, page_params = db.execute.call_args_list[2].args
    where = count_sql.as_string().split(" WHERE ")[1]
    assert where in page_sql.as_string()
    assert "status = 'Published'" in where
    for field in ("title", "company_name", "location"):
        assert f"strpos(lower({field}), lower(%s))" in where
    assert "ORDER BY created_at DESC, id DESC" in page_sql.as_string()
    assert count_params == ["ST%_", "ST%_", "FeR", "Hybrid", "Full-time"]
    assert page_params == [*count_params, 2, 2]


def test_empty_page_retains_total_and_requested_page(client):
    with patch.object(repository, "connect") as connect:
        db = connect.return_value.__enter__.return_value
        db.execute.return_value.fetchone.return_value = {"total": 4}
        assert client.get("/api/jobs?page=2").json() == {
            "items": [],
            "page": 2,
            "page_size": 10,
            "total": 4,
        }
        assert db.execute.call_count == 2


def test_employer_list_is_scoped_and_paginated(client):
    empty = JobPage(items=[], page=1, page_size=10, total=0)
    with (
        as_user(),
        patch.object(repository, "for_employer", return_value=empty) as listing,
    ):
        assert client.get("/api/employer/jobs").json() == empty.model_dump()
        listing.assert_called_once_with(7, ANY)
        assert client.get("/api/employer/jobs?page=0").status_code == 422


@pytest.mark.parametrize("name", list(FIELDS))
def test_all_descriptive_fields_required(client, name):
    with as_user():
        body = FIELDS.copy()
        del body[name]
        assert client.post("/api/jobs", json=body).status_code == 422


def test_only_supplied_fields_are_written_inside_ownership_predicate(client):
    with as_user(), patch.object(repository, "connect") as connect:
        db = connect.return_value.__enter__.return_value
        db.execute.return_value.fetchone.return_value = JOB.model_dump()
        assert client.patch("/api/jobs/1", json={"title": JOB.title}).status_code == 200
        statement, values = db.execute.call_args.args
        assert (
            'SET "title" = %s, updated_at = clock_timestamp() WHERE id = %s AND employer_id = %s'
            in statement.as_string()
        )
        assert values == (JOB.title, JOB.id, JOB.employer_id)


def test_employer_scope_includes_both_statuses(client):
    with as_user(), patch.object(repository, "connect") as connect:
        db = connect.return_value.__enter__.return_value
        db.execute.return_value.fetchone.return_value = {"total": 0}
        assert client.get("/api/employer/jobs").json()["total"] == 0
        count, params = db.execute.call_args.args
        assert count.as_string().endswith("WHERE employer_id = %s")
        assert params == [JOB.employer_id]
