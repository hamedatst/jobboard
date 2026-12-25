import secrets
from datetime import timedelta
from hashlib import sha256

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from . import repository
from .types import Role, User

TOKEN_LIFETIME = timedelta(hours=1)
_hasher = PasswordHasher()
_dummy_hash = _hasher.hash(secrets.token_urlsafe(32))


def register(email: str, password: str, role: Role) -> User | None:
    return repository.insert_user(email, _hasher.hash(password), role)


def login(email: str, password: str) -> str | None:
    credentials = repository.credentials(email)
    stored_hash = credentials[1] if credentials else _dummy_hash
    try:
        _hasher.verify(stored_hash, password)
    except VerifyMismatchError:
        return None
    if credentials is None:
        return None
    token = secrets.token_urlsafe(32)
    repository.store_token(
        sha256(token.encode()).digest(), credentials[0], TOKEN_LIFETIME
    )
    return token


def resolve_user(token: str) -> User | None:
    return repository.user_for_token(sha256(token.encode()).digest())
