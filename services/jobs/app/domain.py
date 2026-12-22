"""Domain vocabulary shared by the layers of the Jobs service."""

from enum import StrEnum


class JobStatus(StrEnum):
    PUBLISHED = "Published"
    CLOSED = "Closed"


class WorkMode(StrEnum):
    REMOTE = "Remote"
    HYBRID = "Hybrid"
    ON_SITE = "On-site"


class EmploymentType(StrEnum):
    FULL_TIME = "Full-time"
    PART_TIME = "Part-time"
    INTERNSHIP = "Internship"


class Role(StrEnum):
    """Account role, as asserted by access tokens issued by the Identity service."""

    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"
