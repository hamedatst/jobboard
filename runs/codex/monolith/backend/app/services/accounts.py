from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol

from app.services.security import AccessTokens, hash_password, verify_password


class Role(StrEnum):
    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


@dataclass(frozen=True)
class User:
    id: int
    email: str
    role: Role


class UserStore(Protocol):
    def create(self, email: str, password_hash: str, role: Role) -> User | None: ...
    def credentials(self, email: str) -> tuple[User, str] | None: ...
    def by_id(self, user_id: int) -> User | None: ...


class DuplicateEmail(Exception):
    pass


class Unauthenticated(Exception):
    pass


class Forbidden(Exception):
    pass


def require_role(user: User, required: Role) -> User:
    if user.role != required:
        raise Forbidden
    return user


class Accounts:
    def __init__(self, users: UserStore):
        self.users = users
        self.tokens = AccessTokens()
        # Keep the cost of an unknown email comparable to an incorrect password.
        self._dummy_hash = hash_password("")

    def register(self, email: str, password: str, role: Role) -> User:
        user = self.users.create(email.strip().lower(), hash_password(password), role)
        if user is None:
            raise DuplicateEmail
        return user

    def login(self, email: str, password: str) -> str:
        record = self.users.credentials(email.strip().lower())
        valid = verify_password(password, record[1] if record else self._dummy_hash)
        if not record or not valid:
            raise Unauthenticated
        return self.tokens.issue(record[0].id)

    def current_user(self, token: str) -> User:
        user_id = self.tokens.lookup(token)
        user = self.users.by_id(user_id) if user_id is not None else None
        if user is None:
            raise Unauthenticated
        return user
