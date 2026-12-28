"""HTTP routes for the `jobs` module."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from identity.public import UserRole
from jobs.api.schemas import JobCreateRequest, JobResponse, JobUpdateRequest
from jobs.service import use_cases
from jobs.service.types import EmploymentType, WorkMode
from shared.database import DbSession, get_db
from shared.pagination import DEFAULT_PAGE, DEFAULT_PAGE_SIZE, PaginatedResponse
from shared.security import AuthenticatedPrincipal, get_optional_principal, require_roles

router = APIRouter(prefix="/api", tags=["jobs"])

MAX_PAGE_SIZE = 100


@router.get(
    "/jobs",
    response_model=PaginatedResponse[JobResponse],
    status_code=status.HTTP_200_OK,
)
def search_jobs(
    db: Annotated[DbSession, Depends(get_db)],
    q: Annotated[str | None, Query()] = None,
    location: Annotated[str | None, Query()] = None,
    work_mode: Annotated[WorkMode | None, Query()] = None,
    employment_type: Annotated[EmploymentType | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = DEFAULT_PAGE,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
) -> PaginatedResponse[JobResponse]:
    """Search and browse published jobs ordered newest first."""
    result = use_cases.search_public_jobs(
        db,
        query=q,
        location=location,
        work_mode=work_mode,
        employment_type=employment_type,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse(
        items=[JobResponse.from_record(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.get(
    "/jobs/{job_id}",
    response_model=JobResponse,
    status_code=status.HTTP_200_OK,
)
def get_job(
    job_id: int,
    db: Annotated[DbSession, Depends(get_db)],
    principal: Annotated[AuthenticatedPrincipal | None, Depends(get_optional_principal)],
) -> JobResponse:
    """Retrieve complete details for a published job (or an owned closed job)."""
    record = use_cases.get_job_detail(db, job_id=job_id, principal=principal)
    return JobResponse.from_record(record)


@router.post(
    "/jobs",
    response_model=JobResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_job(
    payload: JobCreateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.EMPLOYER))],
    db: Annotated[DbSession, Depends(get_db)],
) -> JobResponse:
    """Publish a new job posting as an authenticated employer."""
    record = use_cases.create_job(
        db,
        principal=principal,
        title=payload.title,
        company_name=payload.company_name,
        description=payload.description,
        location=payload.location,
        work_mode=payload.work_mode,
        employment_type=payload.employment_type,
    )
    return JobResponse.from_record(record)


@router.patch(
    "/jobs/{job_id}",
    response_model=JobResponse,
    status_code=status.HTTP_200_OK,
)
def update_job(
    job_id: int,
    payload: JobUpdateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.EMPLOYER))],
    db: Annotated[DbSession, Depends(get_db)],
) -> JobResponse:
    """Update or close an employer-owned job posting."""
    record = use_cases.update_owned_job(
        db,
        principal=principal,
        job_id=job_id,
        title=payload.title,
        company_name=payload.company_name,
        description=payload.description,
        location=payload.location,
        work_mode=payload.work_mode,
        employment_type=payload.employment_type,
        status=payload.status,
    )
    return JobResponse.from_record(record)


@router.get(
    "/employer/jobs",
    response_model=PaginatedResponse[JobResponse],
    status_code=status.HTTP_200_OK,
)
def list_employer_jobs(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.EMPLOYER))],
    db: Annotated[DbSession, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = DEFAULT_PAGE,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
) -> PaginatedResponse[JobResponse]:
    """List the authenticated employer's published and closed jobs."""
    result = use_cases.list_employer_owned_jobs(
        db,
        principal=principal,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse(
        items=[JobResponse.from_record(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )
