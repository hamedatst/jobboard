"""Path and query parameters and error documentation shared by the route modules."""

from typing import Annotated, Any

from fastapi import Path, Query

from app.domain.pagination import MAX_PAGE_SIZE
from app.schemas.errors import ErrorResponse

# PostgreSQL integer range: larger ids cannot exist, and larger page numbers would overflow
# the query offset, so both are rejected as invalid input (HTTP 422).
MAX_INTEGER = 2_147_483_647

JobId = Annotated[int, Path(ge=1, le=MAX_INTEGER)]
ApplicationId = Annotated[int, Path(ge=1, le=MAX_INTEGER)]
PageNumber = Annotated[int, Query(ge=1, le=MAX_INTEGER, description="Page number, starting at 1.")]
PageSize = Annotated[
    int,
    Query(ge=1, le=MAX_PAGE_SIZE, description=f"Records per page (1-{MAX_PAGE_SIZE})."),
]


def error_response(description: str) -> dict[str, Any]:
    """OpenAPI documentation of an error status with the ``{"detail": ...}`` body."""
    return {"model": ErrorResponse, "description": description}


UNAUTHENTICATED = error_response("Missing, invalid, or expired access token.")
