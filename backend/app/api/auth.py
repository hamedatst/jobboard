from typing import Annotated

from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.data.users import PostgresUsers
from app.services.accounts import (
    Accounts,
    DuplicateEmail,
    Forbidden,
    Role,
    Unauthenticated,
    User,
    require_role,
)
from app.services.security import TOKEN_LIFETIME

router = APIRouter(prefix="/auth")
accounts = Accounts(PostgresUsers())
bearer = HTTPBearer(auto_error=False)


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str
    password: str = Field(min_length=1)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        try:
            # Permit reserved .test addresses in local fixtures, without DNS queries.
            return validate_email(
                value.strip(), check_deliverability=False, test_environment=True
            ).normalized
        except EmailNotValidError as error:
            raise ValueError("Invalid email address") from error


class Registration(Login):
    password: str = Field(min_length=8)
    role: Role


class AccessToken(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = TOKEN_LIFETIME


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> User:
    if credentials:
        try:
            return accounts.current_user(credentials.credentials)
        except Unauthenticated:
            pass
    raise HTTPException(
        401, "Please log in again.", headers={"WWW-Authenticate": "Bearer"}
    )


def for_role(role: Role):
    def authorize(user: Annotated[User, Depends(current_user)]) -> User:
        try:
            return require_role(user, role)
        except Forbidden:
            raise HTTPException(403, "Insufficient permissions.") from None

    return authorize


@router.post("/register", status_code=201)
def register(body: Registration) -> User:
    try:
        return accounts.register(body.email, body.password, body.role)
    except DuplicateEmail:
        raise HTTPException(409, "This email is already registered.") from None


@router.post("/login")
def login(body: Login, response: Response) -> AccessToken:
    try:
        token = accounts.login(body.email, body.password)
    except Unauthenticated:
        raise HTTPException(401, "Incorrect email or password.") from None
    response.headers["Cache-Control"] = "no-store"
    return AccessToken(access_token=token)


@router.get("/me")
def me(response: Response, user: Annotated[User, Depends(current_user)]) -> User:
    response.headers["Cache-Control"] = "no-store"
    return user
