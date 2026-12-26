"""HTTP request and response schemas for the `identity` module."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from identity.service.types import UserAccount, UserRole


class RegisterRequest(BaseModel):
    """Payload accepted by POST /api/auth/register."""

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: UserRole

    @field_validator("email", mode="before")
    @classmethod
    def strip_email(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class LoginRequest(BaseModel):
    """Payload accepted by POST /api/auth/login."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def strip_email(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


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
