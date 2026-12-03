from pathlib import Path

import psycopg


def transaction() -> psycopg.Connection:
    """Use as a context manager to commit or roll back a multi-step use case."""
    return psycopg.connect()


def initialize_schema() -> None:
    migration = Path(__file__).with_name("002_access_tokens.sql").read_text()
    with psycopg.connect(connect_timeout=5) as conn:
        # Serialize startup DDL if two instances open the same M1 volume.
        conn.execute("SELECT pg_advisory_xact_lock(hashtext('jobboard.schema'))")
        conn.execute(migration)


def schema_is_ready() -> bool:
    """Check the configured database and baseline schema without changing data."""
    try:
        with psycopg.connect(connect_timeout=2, options="-c statement_timeout=2000") as conn:
            result = conn.execute(
                """
                SELECT to_regclass('public.users') IS NOT NULL
                   AND to_regclass('public.jobs') IS NOT NULL
                   AND to_regclass('public.applications') IS NOT NULL
                   AND to_regclass('public.access_tokens') IS NOT NULL
                """
            ).fetchone()
            return result == (True,)
    except psycopg.Error:
        return False
