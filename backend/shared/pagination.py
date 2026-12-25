from pydantic import BaseModel, Field


class Pagination(BaseModel):
    page: int = Field(default=1, gt=0)
    page_size: int = Field(default=10, gt=0)


class Page[T](BaseModel):
    items: list[T]
    page: int
    page_size: int
    total: int
