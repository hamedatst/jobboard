"""Domain vocabulary shared by the layers of the Applications service."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum


class ApplicationStatus(StrEnum):
    SUBMITTED = "Submitted"
    REVIEWED = "Reviewed"
    REJECTED = "Rejected"


class JobStatus(StrEnum):
    """Job status as replicated from the Jobs service."""

    PUBLISHED = "Published"
    CLOSED = "Closed"


class Role(StrEnum):
    """Account role as replicated from the Identity service."""

    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


@dataclass(frozen=True)
class JobSnapshotData:
    """Replicated state of a job, independent of the event wire format."""

    job_id: int
    employer_id: int
    title: str
    company_name: str
    status: JobStatus
    version: int
    source_updated_at: datetime


@dataclass(frozen=True)
class UserSnapshotData:
    """Replicated state of a user account, independent of the event wire format."""

    user_id: int
    email: str
    role: Role
