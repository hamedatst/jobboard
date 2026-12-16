from datetime import UTC, datetime
from typing import Annotated, Literal

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, Field

from app.db.models import User

UserRole = Literal["Candidate", "Employer"]


def _validate_email(value: str) -> str:
    try:
        info = validate_email(
            value.strip(),
            check_deliverability=False,
            test_environment=True,
        )
    except EmailNotValidError as exc:
        raise ValueError(str(exc)) from exc
    return info.normalized


ValidatedEmail = Annotated[str, AfterValidator(_validate_email)]


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class RegisterRequest(BaseModel):
    email: ValidatedEmail
    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole


class LoginRequest(BaseModel):
    email: ValidatedEmail
    password: str = Field(..., min_length=1, max_length=128)


class UserResponse(BaseModel):
    id: str
    email: str
    role: UserRole
    created_at: datetime

    @classmethod
    def from_user(cls, user: User) -> "UserResponse":
        return cls(
            id=str(user.id),
            email=user.email,
            role=user.role,  # type: ignore[arg-type]
            created_at=_ensure_utc(user.created_at),
        )


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserResponse
