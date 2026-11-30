import psycopg


def schema_is_ready() -> bool:
    """Check the configured database and baseline schema without changing data."""
    try:
        with psycopg.connect(connect_timeout=2, options="-c statement_timeout=2000") as conn:
            result = conn.execute(
                """
                SELECT to_regclass('public.users') IS NOT NULL
                   AND to_regclass('public.jobs') IS NOT NULL
                   AND to_regclass('public.applications') IS NOT NULL
                """
            ).fetchone()
            return result == (True,)
    except psycopg.Error:
        return False
