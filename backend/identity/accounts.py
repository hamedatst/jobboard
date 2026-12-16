from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from shared.access import ALGORITHM, AUDIENCE, ISSUER, signing_secret

from . import repository
from .models import AccessToken, Login, Registration, User

TOKEN_LIFETIME = timedelta(minutes=30)
hasher = PasswordHasher()
# Unknown emails take the same password-verification path as existing accounts.
dummy_hash = hasher.hash("jobboard-invalid-account")


class EmailTaken(Exception):
    pass


class InvalidCredentials(Exception):
    pass


def register(details: Registration) -> User:
    password_hash = hasher.hash(details.password.get_secret_value())
    user = repository.create_user(details.email, password_hash, details.role)
    if user is None:
        raise EmailTaken()
    return user


def login(details: Login) -> AccessToken:
    account = repository.credentials_for(details.email)
    encoded = account.password_hash if account else dummy_hash
    try:
        hasher.verify(encoded, details.password.get_secret_value())
    except VerifyMismatchError:
        raise InvalidCredentials() from None
    if account is None:
        raise InvalidCredentials()

    now = datetime.now(UTC)
    claims = {
        "sub": str(account.id),
        "role": account.role.value,
        "iss": ISSUER,
        "aud": AUDIENCE,
        "iat": now,
        "exp": now + TOKEN_LIFETIME,
    }
    return AccessToken(
        access_token=jwt.encode(claims, signing_secret(), algorithm=ALGORITHM)
    )


def current_user(user_id: UUID) -> User:
    user = repository.find_user(user_id)
    if user is None:
        raise InvalidCredentials()
    return user
