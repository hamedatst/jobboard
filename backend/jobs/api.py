from typing import Annotated

from fastapi import APIRouter, Depends, Query

from identity.public import Role, User, require_role

from . import repository, service
from .types import Job, JobFields, JobPage, JobUpdate, Pagination, Search

router = APIRouter(prefix="/api", tags=["jobs"])
Employer = Annotated[User, Depends(require_role(Role.EMPLOYER))]


@router.get("/jobs")
def browse(filters: Annotated[Search, Query()]) -> JobPage:
    return repository.search(filters)


@router.get("/jobs/{job_id}")
def details(job_id: int) -> Job:
    return service.published_job(job_id)


@router.post("/jobs", status_code=201)
def create(body: JobFields, employer: Employer) -> Job:
    return repository.create(employer.id, body)


@router.patch("/jobs/{job_id}")
def edit(job_id: int, body: JobUpdate, employer: Employer) -> Job:
    return service.edit(job_id, employer.id, body)


@router.get("/employer/jobs")
def employer_jobs(
    employer: Employer, paging: Annotated[Pagination, Query()]
) -> JobPage:
    return repository.for_employer(employer.id, paging)


@router.get("/employer/jobs/{job_id}")
def employer_detail(job_id: int, employer: Employer) -> Job:
    return service.owned_job(job_id, employer.id)
