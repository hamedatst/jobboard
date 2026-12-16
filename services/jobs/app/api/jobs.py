from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app.api.dependencies import OptionalCurrentUserDep, require_employer
from app.api.schemas import (
    EmploymentType,
    JobCreateRequest,
    JobListResponse,
    JobResponse,
    JobUpdateRequest,
    WorkMode,
)
from app.core.security import AuthenticatedUser
from app.services.jobs_service import JobNotFoundError, JobOwnershipError, JobsService

router = APIRouter(tags=["jobs"])


def _get_jobs_service(request: Request) -> JobsService:
    return request.app.state.jobs_service


JobsServiceDep = Annotated[JobsService, Depends(_get_jobs_service)]
EmployerDep = Annotated[AuthenticatedUser, Depends(require_employer)]


def _parse_job_id(raw_job_id: str) -> UUID:
    try:
        return UUID(raw_job_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job posting not found.",
        ) from exc


@router.get("/api/jobs", response_model=JobListResponse, status_code=status.HTTP_200_OK)
def search_jobs(
    jobs_service: JobsServiceDep,
    q: Annotated[str | None, Query()] = None,
    location: Annotated[str | None, Query()] = None,
    work_mode: Annotated[WorkMode | None, Query()] = None,
    employment_type: Annotated[EmploymentType | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> JobListResponse:
    result = jobs_service.search_public_jobs(
        q=q,
        location=location,
        work_mode=work_mode,
        employment_type=employment_type,
        page=page,
        page_size=page_size,
    )
    return JobListResponse(
        items=[JobResponse.from_job(job) for job in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.post("/api/jobs", response_model=JobResponse, status_code=status.HTTP_201_CREATED)
def create_job(
    payload: JobCreateRequest,
    employer: EmployerDep,
    jobs_service: JobsServiceDep,
) -> JobResponse:
    job = jobs_service.create_job(
        employer_id=employer.user_id,
        title=payload.title,
        company_name=payload.company_name,
        description=payload.description,
        location=payload.location,
        work_mode=payload.work_mode,
        employment_type=payload.employment_type,
    )
    return JobResponse.from_job(job)


@router.get("/api/jobs/{job_id}", response_model=JobResponse, status_code=status.HTTP_200_OK)
def get_job_details(
    job_id: str,
    jobs_service: JobsServiceDep,
    viewer: OptionalCurrentUserDep,
) -> JobResponse:
    parsed_id = _parse_job_id(job_id)
    try:
        job = jobs_service.get_job(parsed_id, viewer=viewer)
    except JobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    return JobResponse.from_job(job)


@router.patch("/api/jobs/{job_id}", response_model=JobResponse, status_code=status.HTTP_200_OK)
def update_job(
    job_id: str,
    payload: JobUpdateRequest,
    employer: EmployerDep,
    jobs_service: JobsServiceDep,
) -> JobResponse:
    parsed_id = _parse_job_id(job_id)
    try:
        job = jobs_service.update_job(
            job_id=parsed_id,
            employer_id=employer.user_id,
            updates=payload.to_updates(),
        )
    except JobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except JobOwnershipError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    return JobResponse.from_job(job)


@router.get(
    "/api/employer/jobs",
    response_model=JobListResponse,
    status_code=status.HTTP_200_OK,
)
def list_employer_jobs(
    employer: EmployerDep,
    jobs_service: JobsServiceDep,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> JobListResponse:
    result = jobs_service.list_employer_jobs(
        employer_id=employer.user_id,
        page=page,
        page_size=page_size,
    )
    return JobListResponse(
        items=[JobResponse.from_job(job) for job in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )
