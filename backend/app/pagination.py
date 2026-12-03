from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field


class PageQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    page: int = Field(default=1, ge=1, le=2**31 - 1)
    page_size: int = Field(default=10, ge=1, le=100)
    sort: Literal["newest", "oldest"] = "newest"


class Page[T](BaseModel):
    items: list[T]
    page: int
    page_size: int
    total: int
    total_pages: int

    @classmethod
    def from_rows(cls, query: PageQuery, items: list[T], total: int, **metadata) -> Self:
        return cls(items=items, page=query.page, page_size=query.page_size, total=total,
                   total_pages=(total + query.page_size - 1) // query.page_size, **metadata)
