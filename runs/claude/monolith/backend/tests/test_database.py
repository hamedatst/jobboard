"""Tests for database engine configuration and the health check's time bound."""

import socket
import time
from collections.abc import Iterator

import pytest
from sqlalchemy.pool import NullPool, QueuePool

from app.db.database import Database
from app.repositories.health_repository import HealthRepository

CONNECT_TIMEOUT_SECONDS = 1


@pytest.fixture
def silent_server() -> Iterator[int]:
    """A TCP port that accepts connections but never answers, like a frozen PostgreSQL."""
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        listener.bind(("127.0.0.1", 0))
        listener.listen(8)
    except PermissionError:
        listener.close()
        pytest.skip("Binding a local port is not permitted in this environment.")
    try:
        yield listener.getsockname()[1]
    finally:
        listener.close()


def _database(port: int) -> Database:
    return Database(
        f"postgresql+psycopg://jobboard:secret@127.0.0.1:{port}/jobboard",
        CONNECT_TIMEOUT_SECONDS,
    )


def test_application_queries_use_a_pool_and_health_probes_do_not() -> None:
    database = _database(9)
    try:
        assert isinstance(database.engine.pool, QueuePool)
        assert isinstance(database.probe_engine.pool, NullPool)
        with database.session() as session:
            assert session.get_bind() is database.engine
    finally:
        database.dispose()


def test_health_check_gives_up_when_postgres_never_answers(silent_server: int) -> None:
    database = _database(silent_server)
    try:
        started = time.monotonic()
        available = HealthRepository(database.probe_engine).is_database_available()
        elapsed = time.monotonic() - started
    finally:
        database.dispose()

    assert available is False
    assert elapsed < CONNECT_TIMEOUT_SECONDS + 4
