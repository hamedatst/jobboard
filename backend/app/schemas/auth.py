"""Request and response contracts of the authentication endpoints."""

import re
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.db.models.user import EMAIL_MAX_LENGTH
from app.domain.enums import UserRole

PASSWORD_MIN_LENGTH = 8
# Bounds the hashing work per request; far beyond what people type or password managers use.
PASSWORD_MAX_LENGTH = 128
EMAIL_LOCAL_PART_MAX_LENGTH = 64

# The rule browsers apply to <input type="email"> (WHATWG HTML), additionally requiring a dot
# in the domain. The frontend validates with the same pattern.
_EMAIL_PATTERN = re.compile(
    r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+"
    r"@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
    r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+"
)


def _check_email_format(value: str) -> str:
    local_part = value.partition("@")[0]
    if not _EMAIL_PATTERN.fullmatch(value) or len(local_part) > EMAIL_LOCAL_PART_MAX_LENGTH:
        raise ValueError("Enter a valid email address, such as name@example.com.")
    return value


# Surrounding whitespace is ignored; the address is otherwise stored as entered. Uniqueness
# and login lookups ignore case.
EmailAddress = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=EMAIL_MAX_LENGTH),
    AfterValidator(_check_email_format),
]
NewPassword = Annotated[
    str,
    Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH),
]
# Login only checks presence: a wrong password is reported as incorrect credentials (401).
SubmittedPassword = Annotated[str, Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)]
SubmittedEmail = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=EMAIL_MAX_LENGTH),
]


class RegisterRequest(BaseModel):
    email: EmailAddress
    password: NewPassword = Field(
        description=f"At least {PASSWORD_MIN_LENGTH} characters.",
    )
    role: UserRole


class LoginRequest(BaseModel):
    email: SubmittedEmail
    password: SubmittedPassword


class UserResponse(BaseModel):
    """Public representation of an account. Never includes the password hash."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    role: UserRole


class AccessTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105  (OAuth 2 token type, not a secret)
    expires_in: int = Field(description="Seconds until the access token expires.")
