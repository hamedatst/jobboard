"""Shared pagination response contract matching the SRS API specification."""

from pydantic import BaseModel, Field

DEFAULT_PAGE = 1
DEFAULT_PAGE_SIZE = 10


class PaginatedResponse[T](BaseModel):
    """Standard paginated list envelope for list endpoints."""

    items: list[T]
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)
    total: int = Field(ge=0)
