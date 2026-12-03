import psycopg
from psycopg import errors
import pytest


def test_postgres_enforces_unique_records_and_foreign_keys(actors):
    owner = actors["owner"][0]
    candidate = actors["candidate"][0]
    with psycopg.connect() as conn, conn.transaction(force_rollback=True):
        job = conn.execute(
            """
            INSERT INTO jobs (employer_id, title, company_name, description, location, work_mode, employment_type)
            VALUES (%s, 'Engineer', 'Example', 'Design and maintain our test systems.', 'Rome', 'Hybrid', 'Full-time')
            RETURNING id
            """, (owner,),
        ).fetchone()[0]
        submit = """
            INSERT INTO applications (job_id, candidate_id, cover_letter)
            VALUES (%s, %s, 'I have experience testing databases.')
        """
        conn.execute(submit, (job, candidate))

        # Each rejected statement rolls back to its own savepoint.
        with pytest.raises(errors.UniqueViolation), conn.transaction():
            conn.execute(submit, (job, candidate))
        with pytest.raises(errors.UniqueViolation), conn.transaction():
            conn.execute(
                """INSERT INTO users (email, password_hash, role)
                   SELECT upper(email), password_hash, role FROM users WHERE id = %s""", (owner,),
            )
        with pytest.raises(errors.ForeignKeyViolation), conn.transaction():
            conn.execute("DELETE FROM users WHERE id = %s", (owner,))
        with pytest.raises(errors.ForeignKeyViolation), conn.transaction():
            conn.execute("DELETE FROM users WHERE id = %s", (candidate,))
        with pytest.raises(errors.ForeignKeyViolation), conn.transaction():
            conn.execute("DELETE FROM jobs WHERE id = %s", (job,))
