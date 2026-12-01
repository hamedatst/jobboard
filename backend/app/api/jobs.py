from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response

from app.accounts import User
from app.api.auth import authenticated_user, optional_user
from app.jobs import Job, JobCreate, JobPage, JobPatch, JobSearch, PageQuery
from app.services import jobs

router = APIRouter(tags=["jobs"])
CurrentUser = Annotated[User, Depends(authenticated_user)]
JobId = Annotated[int, Path(ge=1, le=2**63 - 1)]


@router.get("/jobs")
def search(query: Annotated[JobSearch, Query()]) -> JobPage:
    return jobs.search(query)


@router.get("/jobs/{job_id}")
def details(job_id: JobId, viewer: Annotated[User | None, Depends(optional_user)], response: Response) -> Job:
    response.headers["Cache-Control"] = "private, no-store"
    return jobs.details(job_id, viewer)


@router.post("/jobs", status_code=201)
def create(posting: JobCreate, user: CurrentUser) -> Job:
    return jobs.create(user, posting)


@router.patch("/jobs/{job_id}")
def edit(job_id: JobId, changes: JobPatch, user: CurrentUser) -> Job:
    return jobs.edit(user, job_id, changes)


@router.get("/employer/jobs")
def owned(query: Annotated[PageQuery, Query()], user: CurrentUser, response: Response) -> JobPage:
    response.headers["Cache-Control"] = "private, no-store"
    return jobs.owned(user, query)
