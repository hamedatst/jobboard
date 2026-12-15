"""Aggregates all route modules under the ``/api`` prefix."""

from fastapi import APIRouter

from app.api.routes import applications, auth, health, jobs

api_router = APIRouter(prefix="/api")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(jobs.router)
api_router.include_router(applications.router)
