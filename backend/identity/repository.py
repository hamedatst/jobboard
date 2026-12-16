from pathlib import Path
from uuid import UUID

import psycopg
from psycopg.rows import class_row

from shared.access import Role

from .models import Credentials, User


def initialize_schema() -> None:
    schema = Path(__file__).with_name("schema.sql").read_text()
    with psycopg.connect(connect_timeout=2) as connection:
        # Serialize first startup if multiple Identity instances share the volume.
        connection.execute("SELECT pg_advisory_xact_lock(74032001)")
        connection.execute(schema)


def create_user(email: str, password_hash: str, role: Role) -> User | None:
    with psycopg.connect(connect_timeout=2, row_factory=class_row(User)) as connection:
        user = connection.execute(
            """INSERT INTO users (email, password_hash, role) VALUES (%s, %s, %s)
               ON CONFLICT (lower(email)) DO NOTHING RETURNING id, email, role""",
            (email, password_hash, role.value),
        ).fetchone()
        if user and role == Role.CANDIDATE:
            connection.execute(
                "INSERT INTO candidate_announcements (candidate_id) VALUES (%s)",
                (user.id,),
            )
        return user


def credentials_for(email: str) -> Credentials | None:
    with psycopg.connect(
        connect_timeout=2, row_factory=class_row(Credentials)
    ) as connection:
        return connection.execute(
            "SELECT id, email, role, password_hash FROM users WHERE lower(email) = lower(%s)",
            (email,),
        ).fetchone()


def find_user(user_id: UUID) -> User | None:
    with psycopg.connect(connect_timeout=2, row_factory=class_row(User)) as connection:
        return connection.execute(
            "SELECT id, email, role FROM users WHERE id = %s", (user_id,)
        ).fetchone()
