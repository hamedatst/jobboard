"""Explicit public interface of the `identity` module.

Other modules may import ONLY from this module (`identity.public`).
Persistence models, database queries, and internal layers are never exposed here.
"""

from dataclasses import dataclass
from enum import StrEnum


class UserRole(StrEnum):
    """Account roles defined by the SRS."""

    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


@dataclass(frozen=True, slots=True)
class UserSummary:
    """Public read-only projection of a user account (never includes password hashes)."""

    id: int
    email: str
    role: UserRole
