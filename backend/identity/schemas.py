"""Request and response bodies of the identity API (API layer, internal)."""

from datetime import datetime
from typing import Annotated, Literal

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, StringConstraints

from identity.domain import EMAIL_MAX_LENGTH, IssuedAccessToken, Role, User

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128


def _validate_email_address(value: str) -> str:
    """Check the syntax of an email address and return it trimmed, as entered.

    Letter case is preserved; uniqueness is enforced case-insensitively by the
    database. ``test_environment`` also accepts reserved ``.test`` domains.
    """
    candidate = value.strip()
    try:
        validate_email(candidate, check_deliverability=False, test_environment=True)
    except EmailNotValidError as error:
        raise ValueError(str(error)) from error
    return candidate


EmailAddress = Annotated[
    str,
    StringConstraints(max_length=EMAIL_MAX_LENGTH + 64),  # bound input before parsing
    AfterValidator(_validate_email_address),
]
NewPassword = Annotated[
    str, StringConstraints(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)
]


class RegistrationRequest(BaseModel):
    email: EmailAddress
    password: NewPassword
    role: Role


class LoginRequest(BaseModel):
    email: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=EMAIL_MAX_LENGTH)
    ]
    password: Annotated[str, StringConstraints(min_length=1, max_length=PASSWORD_MAX_LENGTH)]


class UserResponse(BaseModel):
    id: int
    email: str
    role: Role
    created_at: datetime

    @classmethod
    def from_user(cls, user: User) -> "UserResponse":
        return cls(id=user.id, email=user.email, role=user.role, created_at=user.created_at)


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105 - OAuth 2 token type, not a secret
    expires_in: int

    @classmethod
    def from_token(cls, token: IssuedAccessToken) -> "TokenResponse":
        return cls(access_token=token.value, expires_in=token.expires_in)
