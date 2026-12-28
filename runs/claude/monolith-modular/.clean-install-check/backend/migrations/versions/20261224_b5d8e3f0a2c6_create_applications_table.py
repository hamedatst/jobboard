"""Create the applications table (applications module).

Revision ID: b5d8e3f0a2c6
Revises: 7c2e4b9a1f35
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b5d8e3f0a2c6"
down_revision: str | Sequence[str] | None = "7c2e4b9a1f35"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "applications",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("job_id", sa.Integer(), nullable=False),
        sa.Column("candidate_id", sa.Integer(), nullable=False),
        sa.Column("cover_letter", sa.String(length=1000), nullable=False),
        sa.Column("resume_url", sa.String(length=2048), nullable=True),
        sa.Column("status", sa.String(length=20), server_default="Submitted", nullable=False),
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
            "status IN ('Submitted', 'Reviewed', 'Rejected')",
            name=op.f("ck_applications_status"),
        ),
        # Cross-module foreign keys: applications -> jobs (jobs module) and
        # applications -> users (identity module). No cascading deletes.
        sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], name=op.f("fk_applications_job_id_jobs")),
        sa.ForeignKeyConstraint(
            ["candidate_id"], ["users.id"], name=op.f("fk_applications_candidate_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_applications")),
        # One application per candidate and job.
        sa.UniqueConstraint(
            "job_id", "candidate_id", name=op.f("uq_applications_job_id_candidate_id")
        ),
    )
    op.create_index(
        "ix_applications_candidate_id_created_at",
        "applications",
        ["candidate_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_applications_job_id_created_at",
        "applications",
        ["job_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_applications_job_id_created_at", table_name="applications")
    op.drop_index("ix_applications_candidate_id_created_at", table_name="applications")
    op.drop_table("applications")
