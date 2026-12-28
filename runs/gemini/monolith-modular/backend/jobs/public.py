"""Explicit public interface of the `jobs` module.

Other modules may import ONLY from this module (`jobs.public`).
Persistence models, database queries, and internal layers are never exposed here.
"""

from collections.abc import Sequence

from jobs.service import use_cases
from jobs.service.types import EmploymentType, JobStatus, JobSummary, WorkMode
from shared.database import DbSession

__all__ = [
    "EmploymentType",
    "JobStatus",
    "JobSummary",
    "WorkMode",
    "get_job_summaries_by_ids",
    "get_job_summary",
]


def get_job_summary(db: DbSession, job_id: int) -> JobSummary | None:
    """Return a public summary of a job posting by ID, or None if not found."""
    return use_cases.get_job_summary(db, job_id)


def get_job_summaries_by_ids(db: DbSession, job_ids: Sequence[int]) -> dict[int, JobSummary]:
    """Return public job summaries keyed by job ID for the requested IDs."""
    return use_cases.get_job_summaries_by_ids(db, job_ids)
