"""HTTP request and response schemas for the `identity` module."""

from datetime import datetime
from typing import Annotated, Literal

from email_validator import EmailNotValidError, validate_email
from pydantic import BaseModel, BeforeValidator, Field

from identity.service.types import UserAccount, UserRole

MAX_EMAIL_LENGTH = 255


def _validate_email_address(value: object) -> str:
    """Validate email syntax while allowing RFC 2606 test domains (such as `.test`)."""
    if not isinstance(value, str):
        raise ValueError("Email address must be a string.")
    cleaned = value.strip()
    if len(cleaned) > MAX_EMAIL_LENGTH:
        raise ValueError(f"Email address must be at most {MAX_EMAIL_LENGTH} characters.")
    try:
        validated = validate_email(
            cleaned,
            check_deliverability=False,
            test_environment=True,
        )
    except EmailNotValidError as exc:
        raise ValueError(str(exc)) from exc
    return validated.normalized


ValidEmail = Annotated[str, BeforeValidator(_validate_email_address)]


class RegisterRequest(BaseModel):
    """Payload accepted by POST /api/auth/register."""

    email: ValidEmail
    password: str = Field(min_length=8, max_length=128)
    role: UserRole


class LoginRequest(BaseModel):
    """Payload accepted by POST /api/auth/login."""

    email: ValidEmail
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    """Safe user representation returned by identity endpoints (never includes secrets)."""

    id: int
    email: str
    role: UserRole
    created_at: datetime

    @classmethod
    def from_account(cls, account: UserAccount) -> "UserResponse":
        """Build an API response model from an internal UserAccount projection."""
        return cls(
            id=account.id,
            email=account.email,
            role=account.role,
            created_at=account.created_at,
        )


class LoginResponse(BaseModel):
    """Payload returned by POST /api/auth/login."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserResponse
