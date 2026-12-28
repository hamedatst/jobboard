"""Persistence model owned exclusively by the `identity` module."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shared.database import Base


class User(Base):
    """User account persisted in the `users` table."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('Candidate', 'Employer')", name="ck_users_role"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


Index("uq_users_email_lower", func.lower(User.email), unique=True)
