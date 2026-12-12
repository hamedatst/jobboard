"""Initial schema: users, jobs, and applications (SRS data model).

Revision ID: 0001
Revises:
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ENUM_LENGTH = 20


def _allowed_values(column: str, values: Sequence[str]) -> str:
    quoted = ", ".join(f"'{value}'" for value in values)
    return f"{column} IN ({quoted})"


def _timestamp(name: str) -> sa.Column[object]:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        server_default=sa.func.now(),
        nullable=False,
    )


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=ENUM_LENGTH), nullable=False),
        _timestamp("created_at"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.CheckConstraint(
            _allowed_values("role", ("Candidate", "Employer")),
            name=op.f("ck_users_user_role"),
        ),
    )
    # Case-insensitive email uniqueness; PostgreSQL's canonical form of lower(email).
    op.create_index(
        op.f("uq_users_email_lower"),
        "users",
        [sa.text("lower((email)::text)")],
        unique=True,
    )

    op.create_table(
        "jobs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("employer_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("company_name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.String(length=5000), nullable=False),
        sa.Column("location", sa.String(length=100), nullable=False),
        sa.Column("work_mode", sa.String(length=ENUM_LENGTH), nullable=False),
        sa.Column("employment_type", sa.String(length=ENUM_LENGTH), nullable=False),
        sa.Column(
            "status",
            sa.String(length=ENUM_LENGTH),
            server_default="Published",
            nullable=False,
        ),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_jobs")),
        sa.ForeignKeyConstraint(
            ["employer_id"],
            ["users.id"],
            name=op.f("fk_jobs_employer_id_users"),
            ondelete="RESTRICT",
        ),
        sa.CheckConstraint(
            _allowed_values("work_mode", ("Remote", "Hybrid", "On-site")),
            name=op.f("ck_jobs_work_mode"),
        ),
        sa.CheckConstraint(
            _allowed_values("employment_type", ("Full-time", "Part-time", "Internship")),
            name=op.f("ck_jobs_employment_type"),
        ),
        sa.CheckConstraint(
            _allowed_values("status", ("Published", "Closed")),
            name=op.f("ck_jobs_job_status"),
        ),
    )
    op.create_index(op.f("ix_jobs_employer_id"), "jobs", ["employer_id"])

    op.create_table(
        "applications",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("job_id", sa.Integer(), nullable=False),
        sa.Column("candidate_id", sa.Integer(), nullable=False),
        sa.Column("cover_letter", sa.String(length=1000), nullable=False),
        sa.Column("resume_url", sa.String(length=2048), nullable=True),
        sa.Column(
            "status",
            sa.String(length=ENUM_LENGTH),
            server_default="Submitted",
            nullable=False,
        ),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_applications")),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["jobs.id"],
            name=op.f("fk_applications_job_id_jobs"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["candidate_id"],
            ["users.id"],
            name=op.f("fk_applications_candidate_id_users"),
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint(
            "job_id",
            "candidate_id",
            name=op.f("uq_applications_job_id_candidate_id"),
        ),
        sa.CheckConstraint(
            _allowed_values("status", ("Submitted", "Reviewed", "Rejected")),
            name=op.f("ck_applications_application_status"),
        ),
    )
    op.create_index(op.f("ix_applications_candidate_id"), "applications", ["candidate_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_applications_candidate_id"), table_name="applications")
    op.drop_table("applications")
    op.drop_index(op.f("ix_jobs_employer_id"), table_name="jobs")
    op.drop_table("jobs")
    op.drop_index(op.f("uq_users_email_lower"), table_name="users")
    op.drop_table("users")
