"""Job endpoints: public browsing and search, details, and employer job management.

Handlers only translate between HTTP and the service layer, which enforces the rules.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Path, Query, status

from app.api.dependencies import CurrentPrincipal, JobServiceDep, OptionalPrincipal
from app.db.models import Job
from app.domain import Page
from app.schemas.jobs import (
    JobCreateRequest,
    JobPageResponse,
    JobResponse,
    JobSearchParams,
    JobUpdateRequest,
    PageParams,
)

# Positive and within PostgreSQL BIGINT, so out-of-range ids fail validation (422).
JobId = Annotated[int, Path(ge=1, le=2**63 - 1)]

ERRORS: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Missing or invalid access token"},
    status.HTTP_403_FORBIDDEN: {"description": "Not an employer, or not the job's owner"},
    status.HTTP_404_NOT_FOUND: {"description": "No such job"},
}

jobs_router = APIRouter(prefix="/api/jobs", tags=["jobs"])
employer_router = APIRouter(prefix="/api/employer/jobs", tags=["employer"])


def _page(page: Page[Job]) -> JobPageResponse:
    return JobPageResponse(
        items=[JobResponse.from_job(job) for job in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


@jobs_router.get("")
async def search_jobs(
    params: Annotated[JobSearchParams, Query()], jobs: JobServiceDep
) -> JobPageResponse:
    """Published jobs, newest first, filtered by every supplied criterion."""
    return _page(await jobs.search(params.to_filters(), params.to_page_request()))


@jobs_router.get("/{job_id}", responses=ERRORS)
async def get_job(job_id: JobId, viewer: OptionalPrincipal, jobs: JobServiceDep) -> JobResponse:
    """A published job; a closed job only for its owner (otherwise 404)."""
    return JobResponse.from_job(await jobs.get_visible(job_id, viewer))


@jobs_router.post("", status_code=status.HTTP_201_CREATED, responses=ERRORS)
async def create_job(
    payload: JobCreateRequest, actor: CurrentPrincipal, jobs: JobServiceDep
) -> JobResponse:
    return JobResponse.from_job(await jobs.create(actor, payload.to_fields()))


@jobs_router.patch("/{job_id}", responses=ERRORS)
async def update_job(
    job_id: JobId, payload: JobUpdateRequest, actor: CurrentPrincipal, jobs: JobServiceDep
) -> JobResponse:
    """Change any editable field, including ``status`` (closing a job)."""
    return JobResponse.from_job(await jobs.update(actor, job_id, payload.changes()))


@employer_router.get("", responses=ERRORS)
async def list_own_jobs(
    params: Annotated[PageParams, Query()], actor: CurrentPrincipal, jobs: JobServiceDep
) -> JobPageResponse:
    """The caller's jobs, published and closed, newest first."""
    return _page(await jobs.list_own(actor, params.to_page_request()))
