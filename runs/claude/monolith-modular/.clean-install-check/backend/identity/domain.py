"""Domain types and errors of the identity module."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from shared.errors import AuthenticationError, ConflictError

EMAIL_MAX_LENGTH = 254  # RFC 5321 limit for a forward path


class Role(StrEnum):
    """The single role of every registered account."""

    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


@dataclass(frozen=True, slots=True)
class User:
    """A registered account, without credentials."""

    id: int
    email: str
    role: Role
    created_at: datetime


@dataclass(frozen=True, slots=True)
class StoredCredentials:
    """A user together with the stored password hash (never leaves the module)."""

    user: User
    password_hash: str


@dataclass(frozen=True, slots=True)
class IssuedAccessToken:
    """A signed access token and its lifetime in seconds."""

    value: str
    expires_in: int


class EmailAlreadyRegisteredError(ConflictError):
    default_message = "An account with this email address already exists."


class InvalidCredentialsError(AuthenticationError):
    default_message = "Incorrect email address or password."


class AuthenticationRequiredError(AuthenticationError):
    default_message = "Authentication is required. Please log in."


class InvalidAccessTokenError(AuthenticationError):
    default_message = "Your session is invalid or has expired. Please log in again."
