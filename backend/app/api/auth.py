from typing import Annotated

from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, SecretStr

from app.accounts import AccessToken, Role, User
from app.services import accounts

router = APIRouter(prefix="/auth", tags=["accounts"])
bearer = HTTPBearer(auto_error=False)


def normalized_email(value: str) -> str:
    try:
        return validate_email(value.strip(), check_deliverability=False, test_environment=True).normalized
    except EmailNotValidError:
        raise ValueError("Enter a valid email address") from None


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: Annotated[str, AfterValidator(normalized_email)]
    password: Annotated[SecretStr, Field(min_length=1)]


class RegistrationRequest(LoginRequest):
    password: Annotated[SecretStr, Field(min_length=8)]
    role: Role


def unauthorized(message: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, message, headers={"WWW-Authenticate": "Bearer"})


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(request: RegistrationRequest) -> User:
    try:
        return accounts.register(request.email, request.password.get_secret_value(), request.role)
    except accounts.EmailAlreadyRegistered:
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists.") from None


@router.post("/login")
def login(request: LoginRequest, response: Response) -> AccessToken:
    try:
        token = accounts.login(request.email, request.password.get_secret_value())
    except accounts.InvalidCredentials:
        raise unauthorized("Incorrect email or password.") from None
    response.headers["Cache-Control"] = "no-store"
    return token


def optional_user(request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> User | None:
    if "Authorization" not in request.headers:
        return None
    user = accounts.current_user(credentials.credentials) if credentials else None
    if user is None:
        raise unauthorized("A valid access token is required.")
    return user


def authenticated_user(user: Annotated[User | None, Depends(optional_user)]) -> User:
    if user is None:
        raise unauthorized("A valid access token is required.")
    return user


CurrentUser = Annotated[User, Depends(authenticated_user)]


@router.get("/me")
def me(user: CurrentUser, response: Response) -> User:
    response.headers["Cache-Control"] = "no-store"
    return user
