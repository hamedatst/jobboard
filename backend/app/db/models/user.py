"""User ORM model."""

from datetime import UTC, datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class UserRole(StrEnum):
    """Allowed registered user roles."""

    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


class User(Base):
    """Registered platform user (Candidate or Employer)."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('Candidate', 'Employer')",
            name="role_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )

    jobs: Mapped[list["Job"]] = relationship(  # noqa: F821
        back_populates="employer",
        cascade="save-update, merge",
    )
    applications: Mapped[list["Application"]] = relationship(  # noqa: F821
        back_populates="candidate",
        cascade="save-update, merge",
    )


Index("ix_users_email_lower_unique", func.lower(User.email), unique=True)
