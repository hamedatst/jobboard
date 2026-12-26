"""HTTP routes for the `applications` module (populated in the applications milestone)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["applications"])
