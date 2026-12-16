"""Request and response schemas for authentication and user accounts."""

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

RoleLiteral = Literal["Candidate", "Employer"]

_LOCAL_PART_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$")
_DOMAIN_LABEL_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$")
_TLD_RE = re.compile(r"^[A-Za-z]{2,}$")


def _validate_email(value: str) -> str:
    """Validate and trim an email address without extra runtime dependencies."""
    email = value.strip()
    if not email or len(email) > 254 or "@" not in email:
        raise ValueError("Enter a valid email address.")

    parts = email.split("@")
    if len(parts) != 2:
        raise ValueError("Enter a valid email address.")

    local_part, domain = parts
    if (
        not local_part
        or len(local_part) > 64
        or local_part.startswith(".")
        or local_part.endswith(".")
        or ".." in local_part
        or not _LOCAL_PART_RE.match(local_part)
    ):
        raise ValueError("Enter a valid email address.")

    if (
        not domain
        or len(domain) > 253
        or "." not in domain
        or domain.startswith(".")
        or domain.endswith(".")
        or ".." in domain
    ):
        raise ValueError("Enter a valid email address.")

    labels = domain.split(".")
    if len(labels) < 2 or not _TLD_RE.match(labels[-1]):
        raise ValueError("Enter a valid email address.")

    if any(not _DOMAIN_LABEL_RE.match(label) for label in labels):
        raise ValueError("Enter a valid email address.")

    return email


class RegisterRequest(BaseModel):
    """Payload accepted by POST /api/auth/register."""

    email: str = Field(..., max_length=254)
    password: str = Field(..., min_length=8, max_length=128)
    role: RoleLiteral

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, value: str) -> str:
        return _validate_email(value)

    @field_validator("password")
    @classmethod
    def validate_password_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Password must contain at least 8 non-whitespace characters.")
        return value


class LoginRequest(BaseModel):
    """Payload accepted by POST /api/auth/login."""

    email: str = Field(..., max_length=254)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, value: str) -> str:
        return _validate_email(value)


class UserResponse(BaseModel):
    """Public user representation returned by registration, login, and /api/auth/me."""

    id: int
    email: str
    role: RoleLiteral
    created_at: datetime


class LoginResponse(BaseModel):
    """Payload returned by POST /api/auth/login."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserResponse
