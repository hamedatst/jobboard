from typing import Annotated

from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

from . import service
from .access import current_user
from .types import Role, User

router = APIRouter(prefix="/api/auth", tags=["accounts"])


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str
    password: SecretStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        try:
            address = validate_email(
                value.strip(), check_deliverability=False, test_environment=True
            )
        except EmailNotValidError as exc:
            raise ValueError("Enter a valid email address.") from exc
        return address.normalized.lower()


class Registration(Credentials):
    password: Annotated[SecretStr, Field(min_length=8)]
    role: Role


class AccessToken(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


@router.post("/register", status_code=201)
def register(body: Registration) -> User:
    user = service.register(body.email, body.password.get_secret_value(), body.role)
    if user is None:
        raise HTTPException(409, "This email address is already registered.")
    return user


@router.post("/login")
def login(body: Credentials, response: Response) -> AccessToken:
    token = service.login(body.email, body.password.get_secret_value())
    if token is None:
        raise HTTPException(401, "Incorrect email or password.")
    response.headers["Cache-Control"] = "no-store"
    return AccessToken(
        access_token=token, expires_in=int(service.TOKEN_LIFETIME.total_seconds())
    )


@router.get("/me")
def me(user: Annotated[User, Depends(current_user)], response: Response) -> User:
    response.headers["Cache-Control"] = "no-store"
    return user
