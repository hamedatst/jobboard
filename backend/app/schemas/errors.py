"""Error response contract, documented in the OpenAPI schema."""

from pydantic import BaseModel


class ErrorResponse(BaseModel):
    detail: str
