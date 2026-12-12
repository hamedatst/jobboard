"""User accounts. Each account has exactly one role."""

from sqlalchemy import Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, string_enum
from app.db.models.mixins import CreatedAtMixin
from app.domain.enums import UserRole

EMAIL_MAX_LENGTH = 254
PASSWORD_HASH_MAX_LENGTH = 255

# Email uniqueness is case-insensitive (SRS) and enforced by the database itself. The
# expression is written in PostgreSQL's canonical form of ``lower(email)`` for a VARCHAR
# column, so Alembic's schema comparison matches the reflected index exactly.
EMAIL_LOWER_UNIQUE_INDEX = "uq_users_email_lower"
EMAIL_LOWER_EXPRESSION = "lower((email)::text)"


class User(CreatedAtMixin, Base):
    __tablename__ = "users"
    __table_args__ = (Index(EMAIL_LOWER_UNIQUE_INDEX, text(EMAIL_LOWER_EXPRESSION), unique=True),)

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH))
    password_hash: Mapped[str] = mapped_column(String(PASSWORD_HASH_MAX_LENGTH))
    role: Mapped[UserRole] = mapped_column(string_enum(UserRole, "user_role"))
