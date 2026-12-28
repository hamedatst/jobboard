from typing import Annotated

from fastapi import APIRouter, Depends, Query

from identity.public import Role, User, require_role
from shared.pagination import Page, Pagination

from . import service
from .types import (
    ApplicantPage,
    Application,
    CandidateApplication,
    StatusChange,
    Submission,
)

router = APIRouter(prefix="/api", tags=["applications"])
Candidate = Annotated[User, Depends(require_role(Role.CANDIDATE))]
Employer = Annotated[User, Depends(require_role(Role.EMPLOYER))]
Paging = Annotated[Pagination, Query()]


@router.post("/jobs/{job_id}/applications", status_code=201)
def submit(job_id: int, body: Submission, candidate: Candidate) -> Application:
    return service.submit(job_id, candidate.id, body)


@router.get("/me/applications")
def tracking(candidate: Candidate, paging: Paging) -> Page[CandidateApplication]:
    return service.tracking(candidate.id, paging)


@router.get("/jobs/{job_id}/applications")
def applicants(job_id: int, employer: Employer, paging: Paging) -> ApplicantPage:
    return service.applicants(job_id, employer.id, paging)


@router.patch("/applications/{application_id}/status")
def review(application_id: int, body: StatusChange, employer: Employer) -> Application:
    return service.review(application_id, employer.id, body.status)
