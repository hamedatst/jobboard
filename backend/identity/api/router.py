"""HTTP routes for the `identity` module (populated in the authentication milestone)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/auth", tags=["identity"])
