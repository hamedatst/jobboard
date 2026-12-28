from datetime import timedelta

from shared.database import connect

from .types import Role, User


def insert_user(email: str, password_hash: str, role: Role) -> User | None:
    with connect() as db:
        row = db.execute(
            """INSERT INTO users (email, password_hash, role) VALUES (%s, %s, %s)
               ON CONFLICT (lower(email)) DO NOTHING RETURNING id, email, role""",
            (email, password_hash, role.value),
        ).fetchone()
        return User(**row) if row else None


def credentials(email: str) -> tuple[int, str] | None:
    with connect() as db:
        row = db.execute(
            "SELECT id, password_hash FROM users WHERE lower(email) = lower(%s)",
            (email,),
        ).fetchone()
        return (row["id"], row["password_hash"]) if row else None


def store_token(digest: bytes, user_id: int, lifetime: timedelta) -> None:
    with connect() as db:
        db.execute("DELETE FROM access_tokens WHERE expires_at <= now()")
        db.execute(
            """INSERT INTO access_tokens (digest, user_id, expires_at)
               VALUES (%s, %s, now() + %s)""",
            (digest, user_id, lifetime),
        )


def user_for_token(digest: bytes) -> User | None:
    with connect() as db:
        row = db.execute(
            """SELECT u.id, u.email, u.role FROM users u
               JOIN access_tokens t ON t.user_id = u.id
               WHERE t.digest = %s AND t.expires_at > now()""",
            (digest,),
        ).fetchone()
        return User(**row) if row else None


def user_emails(user_ids: set[int]) -> dict[int, str]:
    if not user_ids:
        return {}
    with connect() as db:
        rows = db.execute(
            "SELECT id, email FROM users WHERE id = ANY(%s)", (list(user_ids),)
        )
        return {row["id"]: row["email"] for row in rows}
