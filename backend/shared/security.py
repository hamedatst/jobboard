"""Shared authenticated principal representation for cross-module authorization checks.

Token issuance belongs strictly to the `identity` module; this file only defines
the lightweight authenticated identity data passed to request dependencies.
"""

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class AuthenticatedPrincipal:
    """Immutable authenticated user identity extracted from a validated bearer token."""

    user_id: int
    email: str
    role: str
