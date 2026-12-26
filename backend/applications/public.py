"""Explicit public interface of the `applications` module.

Other modules may import ONLY from this module (`applications.public`).
Persistence models, database queries, and internal layers are never exposed here.
"""

from applications.service.types import ApplicationStatus

__all__ = ["ApplicationStatus"]
