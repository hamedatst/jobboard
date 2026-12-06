from collections.abc import Iterator
from contextlib import contextmanager

import psycopg


class DatabaseUnavailable(Exception):
    pass


@contextmanager
def connection() -> Iterator[psycopg.Connection]:
    # Each request uses a fresh connection with the libpq PG* environment settings.
    try:
        with psycopg.connect(
            autocommit=True, connect_timeout=3, options="-c statement_timeout=3000"
        ) as db:
            yield db
    except psycopg.Error as error:
        raise DatabaseUnavailable from error


def can_query_database() -> bool:
    try:
        with connection() as db:
            return db.execute("SELECT 1").fetchone() == (1,)
    except DatabaseUnavailable:
        return False
