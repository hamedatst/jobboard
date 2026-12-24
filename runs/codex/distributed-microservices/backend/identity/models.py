from typing import Annotated
from uuid import UUID

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, SecretStr

from shared.access import Role


def normalize_email(value: str) -> str:
    try:
        address = validate_email(
            value.strip(), check_deliverability=False, test_environment=True
        )
    except EmailNotValidError as exc:
        raise ValueError("Invalid email address") from exc
    return address.normalized.lower()


Email = Annotated[str, AfterValidator(normalize_email)]


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: Email
    password: SecretStr


class Registration(Login):
    role: Role
    password: Annotated[SecretStr, Field(min_length=8)]


class User(BaseModel):
    id: UUID
    email: str
    role: Role


class Credentials(User):
    password_hash: str = Field(repr=False)


class AccessToken(BaseModel):
    access_token: str
    token_type: str = "bearer"
