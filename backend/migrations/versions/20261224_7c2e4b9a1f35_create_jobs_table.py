"""Create the jobs table (jobs module).

Revision ID: 7c2e4b9a1f35
Revises: 3f9a1c2b7d10
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "7c2e4b9a1f35"
down_revision: str | Sequence[str] | None = "3f9a1c2b7d10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "jobs",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("employer_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("company_name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.String(length=5000), nullable=False),
        sa.Column("location", sa.String(length=100), nullable=False),
        sa.Column("work_mode", sa.String(length=20), nullable=False),
        sa.Column("employment_type", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="Published", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "work_mode IN ('Remote', 'Hybrid', 'On-site')", name=op.f("ck_jobs_work_mode")
        ),
        sa.CheckConstraint(
            "employment_type IN ('Full-time', 'Part-time', 'Internship')",
            name=op.f("ck_jobs_employment_type"),
        ),
        sa.CheckConstraint("status IN ('Published', 'Closed')", name=op.f("ck_jobs_status")),
        # Cross-module foreign key: jobs (jobs module) -> users (identity module).
        sa.ForeignKeyConstraint(
            ["employer_id"], ["users.id"], name=op.f("fk_jobs_employer_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_jobs")),
    )
    op.create_index(
        "ix_jobs_status_created_at", "jobs", ["status", "created_at", "id"], unique=False
    )
    op.create_index(
        "ix_jobs_employer_id_created_at", "jobs", ["employer_id", "created_at"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_jobs_employer_id_created_at", table_name="jobs")
    op.drop_index("ix_jobs_status_created_at", table_name="jobs")
    op.drop_table("jobs")
