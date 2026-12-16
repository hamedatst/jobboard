from typing import Annotated

from fastapi import APIRouter, Path, Query, Response

from app.api.auth import CurrentUser
from app.api.jobs import JobId
from app.applications import ApplicantPage, Application, StatusUpdate, Submission, TrackedApplication
from app.pagination import Page, PageQuery
from app.services import applications

router = APIRouter(tags=["applications"])


@router.post("/jobs/{job_id}/applications", status_code=201)
def submit(job_id: JobId, form: Submission, user: CurrentUser) -> Application:
    return applications.submit(user, job_id, form)


@router.get("/me/applications")
def mine(user: CurrentUser, query: Annotated[PageQuery, Query()], response: Response) -> Page[TrackedApplication]:
    response.headers["Cache-Control"] = "private, no-store"
    return applications.mine(user, query)


@router.get("/jobs/{job_id}/applications")
def applicants(job_id: JobId, user: CurrentUser, query: Annotated[PageQuery, Query()], response: Response) -> ApplicantPage:
    response.headers["Cache-Control"] = "private, no-store"
    return applications.applicants(user, job_id, query)


@router.patch("/applications/{application_id}/status")
def review(application_id: Annotated[int, Path(ge=1, le=2**63 - 1)], change: StatusUpdate, user: CurrentUser) -> Application:
    return applications.review(user, application_id, change.status)
