from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .service import resolve_user
from .types import Role, User

_bearer = HTTPBearer(auto_error=False)


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    user = resolve_user(credentials.credentials) if credentials else None
    if user is None:
        raise HTTPException(
            401, "Please log in again.", headers={"WWW-Authenticate": "Bearer"}
        )
    return user


def require_role(role: Role):
    """Dependency for operations whose owning module requires a specific role."""

    def authorize(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role != role:
            raise HTTPException(403, "This account does not have permission.")
        return user

    return authorize
