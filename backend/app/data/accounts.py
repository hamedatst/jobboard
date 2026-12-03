from datetime import datetime, timedelta

from psycopg.rows import class_row

from app.accounts import Role, User
from app.data.database import transaction


def insert_user(email: str, password_hash: str, role: Role) -> User | None:
    with transaction(row_factory=class_row(User)) as conn:
        return conn.execute(
            """
            INSERT INTO users (email, password_hash, role) VALUES (%s, %s, %s)
            ON CONFLICT (lower(email)) DO NOTHING
            RETURNING id, email, role, created_at
            """,
            (email, password_hash, role),
        ).fetchone()


def find_credentials(email: str) -> tuple[int, str] | None:
    with transaction() as conn:
        return conn.execute(
            "SELECT id, password_hash FROM users WHERE lower(email) = lower(%s)",
            (email,),
        ).fetchone()


def save_token(user_id: int, token_hash: bytes, lifetime: timedelta) -> datetime:
    with transaction() as conn:
        conn.execute("DELETE FROM access_tokens WHERE expires_at <= now()")
        row = conn.execute(
            """
            INSERT INTO access_tokens (user_id, token_hash, expires_at)
            VALUES (%s, %s, now() + %s) RETURNING expires_at
            """,
            (user_id, token_hash, lifetime),
        ).fetchone()
        return row[0]


def find_token_user(token_hash: bytes) -> User | None:
    with transaction(row_factory=class_row(User)) as conn:
        return conn.execute(
            """
            SELECT u.id, u.email, u.role, u.created_at
            FROM access_tokens t JOIN users u ON u.id = t.user_id
            WHERE t.token_hash = %s AND t.expires_at > now()
            """,
            (token_hash,),
        ).fetchone()
