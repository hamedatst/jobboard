"""HTTP schemas of the ``/api/auth`` endpoints."""

from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, StringConstraints
from pydantic_core import PydanticCustomError

from app.db.models import User
from app.domain import Role
from app.security.tokens import IssuedToken

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128
EMAIL_MAX_LENGTH = 254

# The WHATWG rule browsers apply to <input type="email">, additionally requiring a dot in the
# domain. The frontend uses the same pattern, so both sides accept exactly the same addresses.
EMAIL_PATTERN = re.compile(
    r"[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+"
    r"@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?"
    r"(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+"
)


def _validate_email(value: str) -> str:
    email = value.strip()
    if len(email) > EMAIL_MAX_LENGTH or not EMAIL_PATTERN.fullmatch(email):
        raise PydanticCustomError("email_invalid", "Enter a valid email address.")
    return email


EmailAddress = Annotated[str, AfterValidator(_validate_email)]


class RegisterRequest(BaseModel):
    email: EmailAddress
    password: str = Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)
    role: Role


class LoginRequest(BaseModel):
    # Login only checks presence: any malformed address simply fails as wrong credentials.
    email: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=EMAIL_MAX_LENGTH)
    ]
    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)


class UserResponse(BaseModel):
    """Public user representation; never contains credentials."""

    id: int
    email: str
    role: Role

    @classmethod
    def from_user(cls, user: User) -> UserResponse:
        return cls(id=user.id, email=user.email, role=Role(user.role))


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105  (the OAuth 2 token type, not a secret)
    expires_in: int = Field(description="Seconds until the access token expires.")
    user: UserResponse

    @classmethod
    def create(cls, user: User, token: IssuedToken) -> LoginResponse:
        return cls(
            access_token=token.value,
            expires_in=token.expires_in,
            user=UserResponse.from_user(user),
        )
