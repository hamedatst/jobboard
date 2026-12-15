"""Job endpoints: public search and details, and employer job management."""

from typing import Annotated, Any

from fastapi import APIRouter, Path, Query, status

from app.api.dependencies import CurrentUser, JobServiceDep, OptionalUser
from app.db.models import Job
from app.domain.enums import EmploymentType, WorkMode
from app.domain.jobs import JobSearchCriteria
from app.domain.pagination import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, Page, PageRequest
from app.schemas.errors import ErrorResponse
from app.schemas.jobs import JobCreateRequest, JobListResponse, JobResponse, JobUpdateRequest

router = APIRouter(tags=["jobs"])

# PostgreSQL integer range: larger ids cannot exist, and larger page numbers would overflow
# the query offset, so both are rejected as invalid input (HTTP 422).
MAX_INTEGER = 2_147_483_647
JobId = Annotated[int, Path(ge=1, le=MAX_INTEGER)]
PageNumber = Annotated[int, Query(ge=1, le=MAX_INTEGER, description="Page number, starting at 1.")]
PageSize = Annotated[
    int,
    Query(ge=1, le=MAX_PAGE_SIZE, description=f"Jobs per page (1-{MAX_PAGE_SIZE})."),
]


def _error(description: str) -> dict[str, Any]:
    return {"model": ErrorResponse, "description": description}


_UNAUTHENTICATED = _error("Missing, invalid, or expired access token.")
_FORBIDDEN = _error("Only employers may do this, and only for their own jobs.")
_NOT_FOUND = _error("The job does not exist, or it is closed and not owned by the requester.")


def _page_response(page: Page[Job]) -> JobListResponse:
    return JobListResponse(
        items=[JobResponse.model_validate(job) for job in page.items],
        page=page.request.page,
        page_size=page.request.page_size,
        total=page.total,
    )


def _optional_text(value: str | None) -> str | None:
    stripped = value.strip() if value is not None else ""
    return stripped or None


@router.get("/jobs", summary="Search published jobs")
def search_jobs(
    service: JobServiceDep,
    q: Annotated[
        str | None,
        Query(max_length=200, description="Case-insensitive text in the title or company name."),
    ] = None,
    location: Annotated[
        str | None, Query(max_length=100, description="Case-insensitive text in the location.")
    ] = None,
    work_mode: WorkMode | None = None,
    employment_type: EmploymentType | None = None,
    page: PageNumber = 1,
    page_size: PageSize = DEFAULT_PAGE_SIZE,
) -> JobListResponse:
    criteria = JobSearchCriteria(
        text=_optional_text(q),
        location=_optional_text(location),
        work_mode=work_mode,
        employment_type=employment_type,
    )
    return _page_response(service.search_jobs(criteria, PageRequest(page, page_size)))


@router.post(
    "/jobs",
    status_code=status.HTTP_201_CREATED,
    summary="Create a job",
    responses={401: _UNAUTHENTICATED, 403: _FORBIDDEN},
)
def create_job(payload: JobCreateRequest, user: CurrentUser, service: JobServiceDep) -> JobResponse:
    return JobResponse.model_validate(service.create_job(user, payload.to_draft()))


@router.get("/jobs/{job_id}", summary="Get job details", responses={404: _NOT_FOUND})
def read_job(job_id: JobId, service: JobServiceDep, viewer: OptionalUser) -> JobResponse:
    """Published jobs for everyone; closed jobs only for the employer who owns them."""
    return JobResponse.model_validate(service.get_job(job_id, viewer))


@router.patch(
    "/jobs/{job_id}",
    summary="Update or close an owned job",
    responses={401: _UNAUTHENTICATED, 403: _FORBIDDEN, 404: _NOT_FOUND},
)
def update_job(
    job_id: JobId, payload: JobUpdateRequest, user: CurrentUser, service: JobServiceDep
) -> JobResponse:
    return JobResponse.model_validate(service.update_job(user, job_id, payload.to_changes()))


@router.get(
    "/employer/jobs",
    summary="List the employer's jobs, including closed ones",
    responses={401: _UNAUTHENTICATED, 403: _FORBIDDEN},
)
def list_employer_jobs(
    user: CurrentUser,
    service: JobServiceDep,
    page: PageNumber = 1,
    page_size: PageSize = DEFAULT_PAGE_SIZE,
) -> JobListResponse:
    return _page_response(service.list_employer_jobs(user, PageRequest(page, page_size)))
