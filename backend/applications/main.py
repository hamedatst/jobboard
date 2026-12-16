from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException

from shared.access import Role, require_role
from shared.event_worker import worker_lifespan
from shared.health import create_service

from .events import consume_events

app = create_service(
    "JobBoard applications",
    lifespan=worker_lifespan(Path(__file__).with_name("schema.sql"), consume_events),
)
candidate = APIRouter(dependencies=[Depends(require_role(Role.CANDIDATE))])
employer = APIRouter(dependencies=[Depends(require_role(Role.EMPLOYER))])


@candidate.post("/api/jobs/{job_id}/applications")
@candidate.get("/api/me/applications")
@employer.get("/api/jobs/{job_id}/applications")
@employer.patch("/api/applications/{application_id}/status")
def application_management():
    # The application workflows will supply the handlers behind these role boundaries.
    raise HTTPException(404, "Not found")


app.include_router(candidate)
app.include_router(employer)
