"""Explicit public interface of the `applications` module.

Other modules may import ONLY from this module (`applications.public`).
Persistence models, database queries, and internal layers are never exposed here.
"""

from enum import StrEnum


class ApplicationStatus(StrEnum):
    """Application review statuses defined by the SRS."""

    SUBMITTED = "Submitted"
    REVIEWED = "Reviewed"
    REJECTED = "Rejected"
