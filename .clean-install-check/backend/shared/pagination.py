"""Pagination of list endpoints (technical code shared by the modules).

SRS, "Search and pagination": list responses are JSON objects with ``items``,
``page`` (starting at 1, default 1), ``page_size`` (default 10) and ``total``
(matching records before pagination); invalid pagination values return 422.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Annotated

from fastapi import Query
from pydantic import BaseModel
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

DEFAULT_PAGE_SIZE = 10
# Upper bound that keeps responses and queries small; larger values return 422.
MAX_PAGE_SIZE = 100


@dataclass(frozen=True, slots=True)
class PageRequest:
    """A requested page: ``page`` starts at 1."""

    page: int = 1
    page_size: int = DEFAULT_PAGE_SIZE

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


@dataclass(frozen=True, slots=True)
class Page[T]:
    """One page of results and the number of all matching records."""

    items: Sequence[T]
    page: int
    page_size: int
    total: int


def page_request(
    page: Annotated[int, Query(ge=1, description="Page number, starting at 1.")] = 1,
    page_size: Annotated[
        int,
        Query(ge=1, le=MAX_PAGE_SIZE, description="Number of records per page."),
    ] = DEFAULT_PAGE_SIZE,
) -> PageRequest:
    """FastAPI dependency reading and validating ``page`` and ``page_size``."""
    return PageRequest(page=page, page_size=page_size)


class PageResponse[T](BaseModel):
    """List response body shared by all list endpoints."""

    items: list[T]
    page: int
    page_size: int
    total: int


def fetch_page[T](session: Session, statement: Select[T], request: PageRequest) -> Page[T]:
    """Run an ordered single-entity ``statement`` for one page.

    The total is counted with the same filters. A page beyond the last one is
    empty; its offset is never sent to the database, so arbitrarily large page
    numbers cannot overflow the database's integer range.
    """
    total = session.scalar(select(func.count()).select_from(statement.order_by(None).subquery()))
    total = total or 0
    items: Sequence[T] = ()
    if request.offset < total:
        items = session.scalars(statement.limit(request.page_size).offset(request.offset)).all()
    return Page(items=items, page=request.page, page_size=request.page_size, total=total)
