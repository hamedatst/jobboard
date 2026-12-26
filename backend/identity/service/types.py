"""Domain value types for the `identity` module."""

from dataclasses import dataclass
from datetime import datetime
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


@dataclass(frozen=True, slots=True)
class UserAccount:
    """Authenticated user account projection returned by identity use cases."""

    id: int
    email: str
    role: UserRole
    created_at: datetime


@dataclass(frozen=True, slots=True)
class LoginResult:
    """Result of a successful login containing the issued token and user details."""

    access_token: str
    user: UserAccount
