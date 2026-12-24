from unittest.mock import MagicMock

import psycopg
import pytest

from applications.main import app as applications
from identity.main import app as identity
from jobs.main import app as jobs
from shared import database


@pytest.mark.anyio
@pytest.mark.parametrize(
    "app", [identity, jobs, applications], ids=["identity", "jobs", "applications"]
)
async def test_service_checks_database_on_every_request(app, monkeypatch, asgi_client):
    connection = MagicMock()
    connect = MagicMock(
        side_effect=[
            connection,
            psycopg.OperationalError("private details"),
            connection,
        ]
    )
    monkeypatch.setattr(database.psycopg, "connect", connect)

    async with asgi_client(app) as client:
        for expected_status in (200, 503, 200):
            response = await client.get("/internal/health")
            assert response.status_code == expected_status
            assert response.headers["cache-control"] == "no-store"
            assert "private details" not in response.text

    assert connect.call_count == 3
    cursor = connection.__enter__.return_value.execute
    assert cursor.call_count == 2
    cursor.assert_called_with("SELECT 1")
