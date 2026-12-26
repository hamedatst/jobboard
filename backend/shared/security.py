"""Shared access-token validation for cross-module request authentication.

Token issuance belongs strictly to the `identity` module. This module provides
only technical bearer-token validation and extraction of the immutable
`AuthenticatedPrincipal` so any module can authenticate incoming requests
without importing `identity` internals or embedding business rules in `shared`.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends, Header
from jwt import InvalidTokenError

from shared.config import Settings, get_settings
from shared.errors import ForbiddenError, UnauthorizedError


@dataclass(frozen=True, slots=True)
class AuthenticatedPrincipal:
    """Immutable authenticated user identity extracted from a validated bearer token."""

    user_id: int
    email: str
    role: str


def decode_access_token(token: str, settings: Settings | None = None) -> AuthenticatedPrincipal:
    """Validate a signed JWT access token and return the authenticated principal."""
    active_settings = settings or get_settings()
    try:
        payload = jwt.decode(
            token,
            active_settings.jwt_secret_key,
            algorithms=[active_settings.jwt_algorithm],
            options={"require": ["sub", "email", "role", "exp", "iat"]},
        )
    except InvalidTokenError as exc:
        raise UnauthorizedError("Invalid or expired access token.") from exc

    subject = payload.get("sub")
    email = payload.get("email")
    role = payload.get("role")

    if not isinstance(subject, str) or not isinstance(email, str) or not isinstance(role, str):
        raise UnauthorizedError("Invalid access token payload.")

    try:
        user_id = int(subject)
    except ValueError as exc:
        raise UnauthorizedError("Invalid access token subject.") from exc

    return AuthenticatedPrincipal(user_id=user_id, email=email, role=role)


def extract_bearer_token(authorization: str | None) -> str:
    """Extract the raw token from an `Authorization: Bearer <token>` header."""
    if not authorization:
        raise UnauthorizedError("Authentication credentials were not provided.")

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise UnauthorizedError("Invalid authorization header format.")

    return token.strip()


def get_current_principal(
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
) -> AuthenticatedPrincipal:
    """FastAPI dependency validating the bearer token on protected endpoints."""
    token = extract_bearer_token(authorization)
    return decode_access_token(token, settings=settings)


def get_optional_principal(
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
) -> AuthenticatedPrincipal | None:
    """Return the authenticated principal when a valid bearer token is supplied, else None."""
    if not authorization:
        return None
    try:
        token = extract_bearer_token(authorization)
        return decode_access_token(token, settings=settings)
    except UnauthorizedError:
        return None


def require_roles(
    *allowed_roles: str,
) -> Callable[[AuthenticatedPrincipal], AuthenticatedPrincipal]:
    """Return a dependency enforcing that the authenticated principal holds an allowed role."""
    allowed = frozenset(allowed_roles)

    def _enforce_role(
        principal: Annotated[AuthenticatedPrincipal, Depends(get_current_principal)],
    ) -> AuthenticatedPrincipal:
        if principal.role not in allowed:
            raise ForbiddenError("Insufficient permissions for this operation.")
        return principal

    return _enforce_role
