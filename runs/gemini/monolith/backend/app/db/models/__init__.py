"""ORM models defined according to docs/SRS.md."""

from app.db.models.application import Application, ApplicationStatus
from app.db.models.job import EmploymentType, Job, JobStatus, WorkMode
from app.db.models.user import User, UserRole

__all__ = [
    "Application",
    "ApplicationStatus",
    "EmploymentType",
    "Job",
    "JobStatus",
    "User",
    "UserRole",
    "WorkMode",
]
