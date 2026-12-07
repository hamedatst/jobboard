from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.auth import for_role
from app.jobs import Job, JobCreate, JobPage, JobUpdate, Pagination, Search
from app.services import jobs
from app.services.accounts import Role, User

router = APIRouter()
Employer = Annotated[User, Depends(for_role(Role.EMPLOYER))]


@router.get("/jobs")
def search(filters: Annotated[Search, Query()]) -> JobPage:
    return jobs.search(filters)


@router.get("/jobs/{job_id}")
def detail(job_id: int) -> Job:
    return jobs.detail(job_id)


@router.post("/jobs", status_code=201)
def create(body: JobCreate, employer: Employer) -> Job:
    return jobs.create(employer, body)


@router.patch("/jobs/{job_id}")
def update(job_id: int, body: JobUpdate, employer: Employer) -> Job:
    return jobs.update(employer, job_id, body)


@router.get("/employer/jobs")
def employer_jobs(
    employer: Employer, pagination: Annotated[Pagination, Query()]
) -> JobPage:
    return jobs.employer_jobs(employer, pagination)
