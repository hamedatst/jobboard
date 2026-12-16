import psycopg


def database_available() -> bool:
    # libpq takes the owning service's credentials and database address from PG*.
    try:
        with psycopg.connect(
            connect_timeout=2, options="-c statement_timeout=1500"
        ) as connection:
            connection.execute("SELECT 1").fetchone()
        return True
    except psycopg.Error:
        return False
