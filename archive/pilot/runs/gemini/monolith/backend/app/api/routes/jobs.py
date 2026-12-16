"""Job posting, management, and public search API routes."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.api.dependencies import (
    JobServiceDep,
    OptionalCurrentUserDep,
    RequireEmployerDep,
)
from app.api.schemas.job import (
    JobCreateRequest,
    JobListResponse,
    JobResponse,
    JobUpdateRequest,
)
from app.db.models import EmploymentType, WorkMode
from app.services.exceptions import AuthorizationError, ResourceNotFoundError

router = APIRouter(tags=["jobs"])


@router.get(
    "/jobs",
    response_model=JobListResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            "description": "Invalid search or pagination query.",
        },
    },
    summary="Search and browse published jobs",
)
def search_jobs(
    job_service: JobServiceDep,
    q: Annotated[str | None, Query(max_length=200)] = None,
    location: Annotated[str | None, Query(max_length=100)] = None,
    work_mode: Annotated[WorkMode | None, Query()] = None,
    employment_type: Annotated[EmploymentType | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> JobListResponse:
    """Search published job postings with optional filters and pagination."""
    result = job_service.search_public_jobs(
        query=q,
        location=location,
        work_mode=work_mode,
        employment_type=employment_type,
        page=page,
        page_size=page_size,
    )
    return JobListResponse(
        items=[JobResponse.model_validate(job) for job in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.get(
    "/jobs/{job_id}",
    response_model=JobResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_404_NOT_FOUND: {"description": "Job posting not found."},
    },
    summary="Retrieve full details for a job posting",
)
def get_job_details(
    job_id: int,
    job_service: JobServiceDep,
    current_user: OptionalCurrentUserDep,
) -> JobResponse:
    """Return full details for a published job, or an owned closed job."""
    try:
        job = job_service.get_job_details(job_id, viewer=current_user)
    except ResourceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    return JobResponse.model_validate(job)


@router.post(
    "/jobs",
    response_model=JobResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Employer role required."},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid job fields."},
    },
    summary="Create a new job posting",
)
def create_job(
    payload: JobCreateRequest,
    employer: RequireEmployerDep,
    job_service: JobServiceDep,
) -> JobResponse:
    """Publish a new job posting owned by the authenticated employer."""
    try:
        job = job_service.create_job(
            employer=employer,
            title=payload.title,
            company_name=payload.company_name,
            description=payload.description,
            location=payload.location,
            work_mode=payload.work_mode,
            employment_type=payload.employment_type,
        )
    except AuthorizationError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    return JobResponse.model_validate(job)


@router.patch(
    "/jobs/{job_id}",
    response_model=JobResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Not authorized to modify this job."},
        status.HTTP_404_NOT_FOUND: {"description": "Job posting not found."},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid job update fields."},
    },
    summary="Update or close an owned job posting",
)
def update_job(
    job_id: int,
    payload: JobUpdateRequest,
    employer: RequireEmployerDep,
    job_service: JobServiceDep,
) -> JobResponse:
    """Update editable fields or status of an employer-owned job posting."""
    try:
        job = job_service.update_job(
            job_id=job_id,
            employer=employer,
            title=payload.title,
            company_name=payload.company_name,
            description=payload.description,
            location=payload.location,
            work_mode=payload.work_mode,
            employment_type=payload.employment_type,
            status=payload.status,
        )
    except ResourceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except AuthorizationError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    return JobResponse.model_validate(job)


@router.get(
    "/employer/jobs",
    response_model=JobListResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Employer role required."},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid pagination query."},
    },
    summary="List all jobs posted by the authenticated employer",
)
def list_employer_jobs(
    employer: RequireEmployerDep,
    job_service: JobServiceDep,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> JobListResponse:
    """Return paginated published and closed jobs owned by the authenticated employer."""
    try:
        result = job_service.list_employer_jobs(
            employer=employer,
            page=page,
            page_size=page_size,
        )
    except AuthorizationError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    return JobListResponse(
        items=[JobResponse.model_validate(job) for job in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )
