from unittest.mock import AsyncMock, MagicMock, patch

import psycopg
import pytest
from fastapi.testclient import TestClient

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
