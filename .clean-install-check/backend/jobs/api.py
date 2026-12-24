"""HTTP endpoints of the jobs module (API layer, internal).

Role and ownership checks are decided by the service layer. They are invoked
from request dependencies, which FastAPI resolves before validating the
request body, so a request that is not permitted is answered with 401/403/404
regardless of its body.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from identity.public import CurrentUser, OptionalCurrentUser, User
from jobs.domain import Job, JobSearch
from jobs.schemas import (
    EmploymentTypeFilter,
    JobCreateRequest,
    JobResponse,
    JobUpdateRequest,
    SearchText,
    WorkModeFilter,
)
from jobs.service import JobService
from shared.database import get_session
from shared.pagination import Page, PageRequest, PageResponse, page_request

router = APIRouter(tags=["jobs"])


def get_job_service(session: Annotated[Session, Depends(get_session)]) -> JobService:
    return JobService(session)


JobServiceDep = Annotated[JobService, Depends(get_job_service)]
Pagination = Annotated[PageRequest, Depends(page_request)]


def require_employer(user: CurrentUser, service: JobServiceDep) -> User:
    service.ensure_employer(user)
    return user


Employer = Annotated[User, Depends(require_employer)]


def require_job_owner(job_id: int, employer: Employer, service: JobServiceDep) -> User:
    service.get_owned_job(employer, job_id)
    return employer


JobOwner = Annotated[User, Depends(require_job_owner)]


def job_search(
    q: Annotated[
        SearchText, Query(description="Case-insensitive text in the title or company name.")
    ] = None,
    location: Annotated[
        SearchText, Query(description="Case-insensitive text in the location.")
    ] = None,
    work_mode: Annotated[WorkModeFilter, Query(description="Exact work mode.")] = None,
    employment_type: Annotated[
        EmploymentTypeFilter, Query(description="Exact employment type.")
    ] = None,
) -> JobSearch:
    return JobSearch(
        text=q or None,
        location=location or None,
        work_mode=work_mode,
        employment_type=employment_type,
    )


ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Not authenticated"},
    status.HTTP_403_FORBIDDEN: {"description": "Not an employer, or not the owner of the job"},
}
NOT_FOUND_RESPONSE: dict[int | str, dict[str, Any]] = {
    status.HTTP_404_NOT_FOUND: {"description": "Job not found (or closed and not owned)"},
}


def _page_response(page: Page[Job]) -> PageResponse[JobResponse]:
    return PageResponse[JobResponse](
        items=[JobResponse.from_job(job) for job in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


@router.get("/jobs", summary="Search published jobs")
def search_jobs(
    criteria: Annotated[JobSearch, Depends(job_search)],
    pagination: Pagination,
    service: JobServiceDep,
) -> PageResponse[JobResponse]:
    """Published jobs matching all given filters, newest first, paginated."""
    return _page_response(service.search_published_jobs(criteria, pagination))


@router.post(
    "/jobs",
    status_code=status.HTTP_201_CREATED,
    summary="Create a job",
    responses=ERROR_RESPONSES,
)
def create_job(
    employer: Employer, payload: JobCreateRequest, service: JobServiceDep
) -> JobResponse:
    job = service.create_job(employer, payload.to_details(), payload.status)
    return JobResponse.from_job(job)


@router.get("/jobs/{job_id}", summary="Get job details", responses=NOT_FOUND_RESPONSE)
def read_job(job_id: int, viewer: OptionalCurrentUser, service: JobServiceDep) -> JobResponse:
    """A published job; a closed job only for its employer."""
    return JobResponse.from_job(service.get_visible_job(job_id, viewer))


@router.patch(
    "/jobs/{job_id}",
    summary="Update or close an owned job",
    responses={**ERROR_RESPONSES, **NOT_FOUND_RESPONSE},
)
def update_job(
    job_id: int, owner: JobOwner, payload: JobUpdateRequest, service: JobServiceDep
) -> JobResponse:
    return JobResponse.from_job(service.update_job(owner, job_id, payload.to_changes()))


@router.get(
    "/employer/jobs",
    summary="List the employer's jobs, including closed",
    responses=ERROR_RESPONSES,
)
def list_employer_jobs(
    employer: Employer, pagination: Pagination, service: JobServiceDep
) -> PageResponse[JobResponse]:
    return _page_response(service.list_employer_jobs(employer, pagination))
