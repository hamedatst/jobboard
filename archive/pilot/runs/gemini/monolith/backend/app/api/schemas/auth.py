"""Pydantic request and response schemas for authentication endpoints."""

from typing import Annotated, Any, Literal

from email_validator import EmailNotValidError, validate_email
from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    WithJsonSchema,
    field_validator,
)

from app.api.schemas.common import UtcDateTime
from app.db.models import UserRole


def _strip_string(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip()
    return value


def _validate_and_normalize_email(value: str) -> str:
    """Validate email syntax while allowing RFC 2606 .test / example.* domains."""
    try:
        validated = validate_email(
            value,
            check_deliverability=False,
            test_environment=True,
        )
    except EmailNotValidError as exc:
        raise ValueError(f"Invalid email address: {exc}") from exc
    return validated.normalized.lower()


NormalizedEmail = Annotated[
    str,
    BeforeValidator(_strip_string),
    Field(min_length=3, max_length=320),
    AfterValidator(_validate_and_normalize_email),
    WithJsonSchema({"type": "string", "format": "email"}),
]


class RegisterRequest(BaseModel):
    """Payload accepted by POST /api/auth/register."""

    email: NormalizedEmail
    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole

    @field_validator("password")
    @classmethod
    def reject_blank_password(cls, value: str) -> str:
        """Ensure password is not composed solely of whitespace."""
        if not value.strip():
            raise ValueError("Password cannot be blank.")
        return value


class LoginRequest(BaseModel):
    """Payload accepted by POST /api/auth/login."""

    email: NormalizedEmail
    password: str = Field(..., min_length=1, max_length=128)


class UserResponse(BaseModel):
    """Public user representation excluding password hashes and credentials."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    role: UserRole
    created_at: UtcDateTime


class TokenResponse(BaseModel):
    """Access token payload returned by POST /api/auth/login."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserResponse
