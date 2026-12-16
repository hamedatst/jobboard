from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.api.auth import for_role
from app.applications import (
    ApplicantPage,
    Application,
    CandidatePage,
    StatusUpdate,
    Submission,
)
from app.jobs import Pagination
from app.services import applications
from app.services.accounts import Role, User


def private_response(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(dependencies=[Depends(private_response)])
Candidate = Annotated[User, Depends(for_role(Role.CANDIDATE))]
Employer = Annotated[User, Depends(for_role(Role.EMPLOYER))]


@router.post("/jobs/{job_id}/applications", status_code=201)
def submit(job_id: int, body: Submission, candidate: Candidate) -> Application:
    try:
        return applications.submit(candidate, job_id, body)
    except applications.JobClosed:
        raise HTTPException(409, "job_closed") from None
    except applications.AlreadyApplied:
        raise HTTPException(409, "already_applied") from None


@router.get("/me/applications")
def mine(
    candidate: Candidate, pagination: Annotated[Pagination, Query()]
) -> CandidatePage:
    return applications.mine(candidate, pagination)


@router.get("/jobs/{job_id}/applications")
def applicants(
    job_id: int, employer: Employer, pagination: Annotated[Pagination, Query()]
) -> ApplicantPage:
    return applications.applicants(employer, job_id, pagination)


@router.patch("/applications/{application_id}/status")
def review(application_id: int, body: StatusUpdate, employer: Employer) -> Application:
    try:
        return applications.review(employer, application_id, body)
    except applications.ApplicationNotFound:
        raise HTTPException(404, "Application not found.") from None
