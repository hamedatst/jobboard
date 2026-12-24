import os
from dataclasses import dataclass
from enum import StrEnum
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

ISSUER = "jobboard-identity"
AUDIENCE = "jobboard-api"
ALGORITHM = "HS256"


class Role(StrEnum):
    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


@dataclass(frozen=True)
class Principal:
    id: UUID
    role: Role


def signing_secret() -> str:
    secret = os.environ.get("ACCESS_TOKEN_SECRET", "")
    if len(secret.encode()) < 32:
        raise RuntimeError("ACCESS_TOKEN_SECRET requires at least 32 bytes")
    return secret


def unauthorized() -> HTTPException:
    return HTTPException(
        401, "Authentication required", headers={"WWW-Authenticate": "Bearer"}
    )


def current_principal(
    credentials: Annotated[
        HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))
    ],
) -> Principal:
    if credentials is None:
        raise unauthorized()
    try:
        claims = jwt.decode(
            credentials.credentials,
            signing_secret(),
            algorithms=[ALGORITHM],
            issuer=ISSUER,
            audience=AUDIENCE,
            options={"require": ["sub", "role", "iat", "exp", "iss", "aud"]},
        )
        return Principal(UUID(claims["sub"]), Role(claims["role"]))
    except (jwt.InvalidTokenError, TypeError, ValueError):
        raise unauthorized() from None


def require_role(required: Role):
    def authorize(
        principal: Annotated[Principal, Depends(current_principal)],
    ) -> Principal:
        if principal.role != required:
            raise HTTPException(403, "Insufficient permissions")
        return principal

    return authorize
