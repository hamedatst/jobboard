from pathlib import Path
from typing import Annotated
from uuid import UUID

import psycopg
from fastapi import Depends, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from shared.access import Principal, Role, current_principal, require_role
from shared.event_worker import worker_lifespan
from shared.health import create_service
from shared.job_events import Job

from . import repository, service
from .events import publish_events
from .models import CreateJob, JobPage, Pagination, PatchJob, Search

app = create_service(
    "JobBoard jobs",
    lifespan=worker_lifespan(Path(__file__).with_name("schema.sql"), publish_events),
)
Employer = Annotated[Principal, Depends(require_role(Role.EMPLOYER))]


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, error: RequestValidationError):
    return JSONResponse({"detail": "Invalid job request"}, status_code=422)


@app.exception_handler(psycopg.OperationalError)
async def unavailable(request: Request, error: psycopg.OperationalError):
    return JSONResponse({"detail": "Service unavailable"}, status_code=503)


@app.post("/api/jobs", status_code=201)
def create(details: CreateJob, employer: Employer) -> Job:
    return service.publish(employer.id, details)


@app.patch("/api/jobs/{job_id}")
def edit(job_id: UUID, details: PatchJob, employer: Employer) -> Job:
    return service.edit(employer.id, job_id, details)


@app.get("/api/jobs")
def browse(filters: Annotated[Search, Query()]) -> JobPage:
    return repository.search(filters)


@app.get("/api/jobs/{job_id}")
def detail(
    job_id: UUID,
    response: Response,
    request: Request,
    credentials: Annotated[
        HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))
    ],
) -> Job:
    viewer = (
        current_principal(credentials) if "authorization" in request.headers else None
    )
    response.headers["Cache-Control"] = "private, no-store"
    return service.detail(job_id, viewer)


@app.get("/api/employer/jobs")
def owned(
    employer: Employer, paging: Annotated[Pagination, Query()], response: Response
) -> JobPage:
    response.headers["Cache-Control"] = "private, no-store"
    return repository.owned(employer.id, paging)
