import psycopg


def can_query_database() -> bool:
    # libpq reads PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD at connection time.
    # A fresh connection lets the next probe recover after a database restart.
    try:
        with psycopg.connect(
            autocommit=True, connect_timeout=3, options="-c statement_timeout=3000"
        ) as connection:
            return connection.execute("SELECT 1").fetchone() == (1,)
    except psycopg.Error:
        return False
