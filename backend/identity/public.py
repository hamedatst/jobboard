"""Explicit public interface of the `identity` module.

Other modules may import ONLY from this module (`identity.public`).
Persistence models, database queries, and internal layers are never exposed here.
"""

from collections.abc import Sequence

from identity.service import use_cases
from identity.service.types import UserRole, UserSummary
from shared.database import DbSession

__all__ = [
    "UserRole",
    "UserSummary",
    "get_user_by_id",
    "get_users_by_ids",
]


def get_user_by_id(db: DbSession, user_id: int) -> UserSummary | None:
    """Return a public summary of a user by ID, or None if not found."""
    return use_cases.get_user_summary(db, user_id)


def get_users_by_ids(db: DbSession, user_ids: Sequence[int]) -> dict[int, UserSummary]:
    """Return public user summaries keyed by user ID for the requested IDs."""
    return use_cases.get_user_summaries(db, user_ids)
