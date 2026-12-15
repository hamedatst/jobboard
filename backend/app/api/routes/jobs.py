"""HTTP routes for public job browsing/search and employer job management."""

from fastapi import APIRouter, Depends, Query, status

from app.api.dependencies import (
    get_job_service,
    get_optional_current_user,
    require_employer,
)
from app.api.schemas.job import (
    EmploymentTypeLiteral,
    JobCreateRequest,
    JobListResponse,
    JobResponse,
    JobUpdateRequest,
    WorkModeLiteral,
)
from app.services.auth_service import AuthenticatedUser
from app.services.job_service import JobRecord, JobService

router = APIRouter(tags=["jobs"])


def _to_job_response(job: JobRecord) -> JobResponse:
    return JobResponse(
        id=job.id,
        employer_id=job.employer_id,
        title=job.title,
        company_name=job.company_name,
        description=job.description,
        location=job.location,
        work_mode=job.work_mode.value,
        employment_type=job.employment_type.value,
        status=job.status.value,
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


@router.get(
    "/jobs",
    response_model=JobListResponse,
    status_code=status.HTTP_200_OK,
    summary="Browse and search published jobs",
)
def list_public_jobs(
    q: str | None = Query(default=None, description="Search title or company name"),
    location: str | None = Query(default=None, description="Filter by location substring"),
    work_mode: WorkModeLiteral | None = Query(default=None, description="Exact work mode"),
    employment_type: EmploymentTypeLiteral | None = Query(
        default=None,
        description="Exact employment type",
    ),
    page: int = Query(default=1, ge=1, description="Page number starting at 1"),
    page_size: int = Query(default=10, ge=1, le=100, description="Records per page"),
    job_service: JobService = Depends(get_job_service),
) -> JobListResponse:
    """Return paginated Published job postings matching the supplied filters."""
    result = job_service.list_public_jobs(
        q=q,
        location=location,
        work_mode=work_mode,
        employment_type=employment_type,
        page=page,
        page_size=page_size,
    )
    return JobListResponse(
        items=[_to_job_response(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.get(
    "/jobs/{job_id}",
    response_model=JobResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve full job posting details",
    responses={
        status.HTTP_200_OK: {"description": "Job details retrieved."},
        status.HTTP_404_NOT_FOUND: {"description": "Job not found."},
    },
)
def get_job_details(
    job_id: int,
    viewer: AuthenticatedUser | None = Depends(get_optional_current_user),
    job_service: JobService = Depends(get_job_service),
) -> JobResponse:
    """Return full details for a published job, or a closed job for its owning employer."""
    job = job_service.get_job(job_id, viewer=viewer)
    return _to_job_response(job)


@router.post(
    "/jobs",
    response_model=JobResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new job posting (Employer only)",
    responses={
        status.HTTP_201_CREATED: {"description": "Job created and published."},
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Employer role required."},
        422: {"description": "Invalid job fields."},
    },
)
def create_job(
    payload: JobCreateRequest,
    current_employer: AuthenticatedUser = Depends(require_employer),
    job_service: JobService = Depends(get_job_service),
) -> JobResponse:
    """Create a new Published job posting owned by the authenticated Employer."""
    created = job_service.create_job(
        employer=current_employer,
        title=payload.title,
        company_name=payload.company_name,
        description=payload.description,
        location=payload.location,
        work_mode=payload.work_mode,
        employment_type=payload.employment_type,
    )
    return _to_job_response(created)


@router.patch(
    "/jobs/{job_id}",
    response_model=JobResponse,
    status_code=status.HTTP_200_OK,
    summary="Update or close an owned job posting (Employer only)",
    responses={
        status.HTTP_200_OK: {"description": "Job updated successfully."},
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Employer role and job ownership required."},
        status.HTTP_404_NOT_FOUND: {"description": "Job not found."},
        422: {"description": "Invalid update fields."},
    },
)
def update_job(
    job_id: int,
    payload: JobUpdateRequest,
    current_employer: AuthenticatedUser = Depends(require_employer),
    job_service: JobService = Depends(get_job_service),
) -> JobResponse:
    """Edit fields or update status (e.g., Close) on a job owned by the Employer."""
    updated = job_service.update_job(
        job_id=job_id,
        employer=current_employer,
        updates=payload.to_update_dict(),
    )
    return _to_job_response(updated)


@router.get(
    "/employer/jobs",
    response_model=JobListResponse,
    status_code=status.HTTP_200_OK,
    summary="List authenticated employer's own jobs (Published and Closed)",
    responses={
        status.HTTP_200_OK: {"description": "Employer job list retrieved."},
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Employer role required."},
    },
)
def list_employer_jobs(
    page: int = Query(default=1, ge=1, description="Page number starting at 1"),
    page_size: int = Query(default=10, ge=1, le=100, description="Records per page"),
    current_employer: AuthenticatedUser = Depends(require_employer),
    job_service: JobService = Depends(get_job_service),
) -> JobListResponse:
    """Return paginated Published and Closed jobs owned by the authenticated Employer."""
    result = job_service.list_employer_jobs(
        employer=current_employer,
        page=page,
        page_size=page_size,
    )
    return JobListResponse(
        items=[_to_job_response(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )
