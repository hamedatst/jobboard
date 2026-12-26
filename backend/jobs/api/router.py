"""HTTP routes for the `jobs` module (populated in the job management milestone)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["jobs"])
