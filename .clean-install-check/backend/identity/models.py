"""Persistence model of the identity module (data-access layer, internal)."""

from datetime import datetime

from sqlalchemy import CheckConstraint, Identity, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from identity.domain import EMAIL_MAX_LENGTH
from shared.database import Base, UtcDateTime


class UserRecord(Base):
    """Row of the ``users`` table, owned by the identity module."""

    __tablename__ = "users"
    __table_args__ = (CheckConstraint("role IN ('Candidate', 'Employer')", name="role"),)
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012 - SQLAlchemy declarative API

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(UtcDateTime(), server_default=func.now())


# Email addresses are unique regardless of letter case (SRS: registration).
USERS_EMAIL_UNIQUE_INDEX = "uq_users_email_lower"
Index(USERS_EMAIL_UNIQUE_INDEX, func.lower(UserRecord.email), unique=True)
