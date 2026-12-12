"""Enumerated values defined by the SRS data model.

Member values are the exact strings exposed by the API and stored in the database.
"""

from enum import StrEnum


class UserRole(StrEnum):
    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


class WorkMode(StrEnum):
    REMOTE = "Remote"
    HYBRID = "Hybrid"
    ON_SITE = "On-site"


class EmploymentType(StrEnum):
    FULL_TIME = "Full-time"
    PART_TIME = "Part-time"
    INTERNSHIP = "Internship"


class JobStatus(StrEnum):
    PUBLISHED = "Published"
    CLOSED = "Closed"


class ApplicationStatus(StrEnum):
    SUBMITTED = "Submitted"
    REVIEWED = "Reviewed"
    REJECTED = "Rejected"
