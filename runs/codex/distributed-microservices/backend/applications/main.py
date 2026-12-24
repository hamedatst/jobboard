from pathlib import Path
from typing import Annotated
from uuid import UUID

import psycopg
from fastapi import Depends, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from shared.access import Principal, Role, require_role
from shared.event_worker import CANDIDATE_QUEUE, worker_lifespan
from shared.health import create_service
from shared.pagination import Page, Pagination

from . import service
from .events import consume_candidates, consume_events
from .models import (
    ApplicantPage,
    Application,
    StatusChange,
    Submission,
    TrackedApplication,
)
from .repository import ProjectionUnavailable

app = create_service(
    "JobBoard applications",
    lifespan=worker_lifespan(
        Path(__file__).with_name("schema.sql"),
        consume_events,
        (CANDIDATE_QUEUE, consume_candidates),
    ),
)
Candidate = Annotated[Principal, Depends(require_role(Role.CANDIDATE))]
Employer = Annotated[Principal, Depends(require_role(Role.EMPLOYER))]
Paging = Annotated[Pagination, Query()]


@app.exception_handler(ProjectionUnavailable)
@app.exception_handler(psycopg.OperationalError)
async def unavailable(request: Request, error: Exception):
    return JSONResponse(
        {"detail": "Application service temporarily unavailable"}, status_code=503
    )


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, error: RequestValidationError):
    return JSONResponse({"detail": "Invalid application request"}, status_code=422)


@app.post("/api/jobs/{job_id}/applications", status_code=201)
def submit(
    job_id: UUID, details: Submission, candidate: Candidate, response: Response
) -> Application:
    response.headers["Cache-Control"] = "private, no-store"
    return service.submit(job_id, candidate.id, details)


@app.get("/api/me/applications")
def tracking(
    candidate: Candidate, paging: Paging, response: Response
) -> Page[TrackedApplication]:
    response.headers["Cache-Control"] = "private, no-store"
    return service.tracking(candidate.id, paging)


@app.get("/api/jobs/{job_id}/applications")
def applicants(
    job_id: UUID, employer: Employer, paging: Paging, response: Response
) -> ApplicantPage:
    response.headers["Cache-Control"] = "private, no-store"
    return service.applicants(job_id, employer.id, paging)


@app.patch("/api/applications/{application_id}/status")
def review(
    application_id: UUID, details: StatusChange, employer: Employer, response: Response
) -> Application:
    response.headers["Cache-Control"] = "private, no-store"
    return service.review(application_id, employer.id, details.status)
