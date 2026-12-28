from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock, patch

import psycopg
import pytest
from fastapi.testclient import TestClient

from identity.public import Role, User
from main import app


def test_health_checks_database_on_every_request_and_recovers():
    connection = MagicMock()
    connection.execute = AsyncMock()
    connection.__aenter__.return_value = connection
    with (
        patch(
            "shared.database.psycopg.AsyncConnection.connect", new_callable=AsyncMock
        ) as connect,
        TestClient(app) as client,
    ):
        connect.side_effect = [
            connection,
            psycopg.OperationalError("sensitive connection details"),
            connection,
        ]
        for code, state in [(200, "ok"), (503, "unavailable"), (200, "ok")]:
            result = client.get("/api/health")
            assert result.status_code == code
            assert result.headers["cache-control"] == "no-store"
            assert result.json() == {"status": state}
    assert connect.await_count == 3
    assert connection.execute.await_count == 2
    connection.execute.assert_awaited_with("SELECT 1")
    assert connection.__aexit__.await_count == 2


@pytest.mark.parametrize("error", [psycopg.OperationalError(), TimeoutError()])
def test_failed_query_is_unavailable(error):
    connection = MagicMock()
    connection.__aenter__.return_value = connection
    connection.execute = AsyncMock(side_effect=error)
    with (
        patch(
            "shared.database.psycopg.AsyncConnection.connect", return_value=connection
        ),
        TestClient(app) as client,
    ):
        result = client.get("/api/health")
    assert result.status_code == 503
    assert result.json() == {"status": "unavailable"}
    connection.__aexit__.assert_awaited_once()


def test_protected_tracking_recovers_on_the_next_request():
    """Exercise auth, candidate scoping and title lookup across one failed DB read."""
    headers = {"Authorization": "Bearer candidate-session"}
    user = User(id=17, email="candidate@example.test", role=Role.CANDIDATE)
    timestamp = datetime(2026, 1, 15, tzinfo=UTC)
    row = {
        "id": 31,
        "job_id": 25,
        "candidate_id": user.id,
        "cover_letter": "I have experience designing public services.",
        "resume_url": None,
        "status": "Reviewed",
        "created_at": timestamp,
        "updated_at": timestamp,
    }

    db = MagicMock()
    count = MagicMock()
    count.fetchone.return_value = {"total": 1}
    db.execute.side_effect = [None, count, [row]]
    with (
        TestClient(app) as client,
        patch("identity.repository.user_for_token", return_value=user) as authenticate,
        patch(
            "applications.repository.connect",
            side_effect=[
                psycopg.OperationalError("private database connection details"),
                db,
            ],
        ) as connect,
        patch(
            "applications.service.job_titles", return_value={25: "Service designer"}
        ) as titles,
    ):
        db.__enter__.return_value = db
        failed = client.get("/api/me/applications", headers=headers)
        assert failed.status_code == 503
        assert failed.json() == {"detail": "Service temporarily unavailable."}
        titles.assert_not_called()

        recovered = client.get("/api/me/applications", headers=headers)
        assert recovered.status_code == 200
        page = recovered.json()
        assert (page["total"], page["page"], page["page_size"]) == (1, 1, 10)
        assert [
            (item["id"], item["candidate_id"], item["job_title"], item["status"])
            for item in page["items"]
        ] == [(31, 17, "Service designer", "Reviewed")]
        titles.assert_called_once_with({25})
        assert connect.call_count == authenticate.call_count == 2
