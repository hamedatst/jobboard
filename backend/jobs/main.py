from fastapi import APIRouter, Depends, HTTPException

from shared.access import Role, require_role
from shared.health import create_service

app = create_service("JobBoard jobs")
employer = APIRouter(dependencies=[Depends(require_role(Role.EMPLOYER))])


@employer.post("/api/jobs")
@employer.patch("/api/jobs/{job_id}")
@employer.get("/api/employer/jobs")
def job_management():
    # The job-management milestone supplies the handlers behind this role boundary.
    raise HTTPException(404, "Not found")


app.include_router(employer)
