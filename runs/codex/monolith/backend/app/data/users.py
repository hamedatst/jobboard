from app.data.database import connection
from app.services.accounts import Role, User


class PostgresUsers:
    def create(self, email: str, password_hash: str, role: Role) -> User | None:
        with connection() as db:
            row = db.execute(
                """INSERT INTO users (email, password_hash, role) VALUES (%s, %s, %s)
                   ON CONFLICT (lower(email)) DO NOTHING RETURNING id, email, role""",
                (email, password_hash, role.value),
            ).fetchone()
            return User(row[0], row[1], Role(row[2])) if row else None

    def credentials(self, email: str) -> tuple[User, str] | None:
        with connection() as db:
            row = db.execute(
                "SELECT id, email, role, password_hash FROM users WHERE lower(email) = %s",
                (email,),
            ).fetchone()
            if row is None:
                return None
            return User(row[0], row[1], Role(row[2])), row[3]

    def by_id(self, user_id: int) -> User | None:
        with connection() as db:
            row = db.execute(
                "SELECT id, email, role FROM users WHERE id = %s", (user_id,)
            ).fetchone()
            return User(row[0], row[1], Role(row[2])) if row else None
