from datetime import timedelta
from hashlib import sha256
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.accounts import AccessToken, Role, User
from app.data import accounts

TOKEN_LIFETIME = timedelta(hours=1)
password_hasher = PasswordHasher()
# Run the same password check for an unknown email as for an existing account.
_dummy_hash = password_hasher.hash(secrets.token_urlsafe(32))


class EmailAlreadyRegistered(Exception):
    pass


class InvalidCredentials(Exception):
    pass


class PermissionDenied(Exception):
    pass


def require_role(user: User, role: Role) -> None:
    if user.role != role:
        article = "An" if role == "Employer" else "A"
        raise PermissionDenied(f"{article} {role.lower()} account is required.")


def register(email: str, password: str, role: Role) -> User:
    user = accounts.insert_user(email.lower(), password_hasher.hash(password), role)
    if user is None:
        raise EmailAlreadyRegistered
    return user


def login(email: str, password: str) -> AccessToken:
    credentials = accounts.find_credentials(email.lower())
    password_hash = credentials[1] if credentials else _dummy_hash
    try:
        password_hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        raise InvalidCredentials from None
    if credentials is None:
        raise InvalidCredentials

    token = secrets.token_urlsafe(32)
    expiry = accounts.save_token(credentials[0], sha256(token.encode()).digest(), TOKEN_LIFETIME)
    return AccessToken(access_token=token, expires_at=expiry)


def current_user(token: str) -> User | None:
    return accounts.find_token_user(sha256(token.encode()).digest())
