"""HTTP routes for the `applications` module."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from applications.api.schemas import (
    ApplicationCreateRequest,
    ApplicationResponse,
    ApplicationStatusUpdateRequest,
    CandidateApplicationResponse,
    EmployerApplicationResponse,
)
from applications.service import use_cases
from identity.public import UserRole
from shared.database import DbSession, get_db
from shared.pagination import DEFAULT_PAGE, DEFAULT_PAGE_SIZE, PaginatedResponse
from shared.security import AuthenticatedPrincipal, require_roles

router = APIRouter(prefix="/api", tags=["applications"])

MAX_PAGE_SIZE = 100


@router.post(
    "/jobs/{job_id}/applications",
    response_model=ApplicationResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_application(
    job_id: int,
    payload: ApplicationCreateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.CANDIDATE))],
    db: Annotated[DbSession, Depends(get_db)],
) -> ApplicationResponse:
    """Submit a candidate application to a published job posting."""
    record = use_cases.submit_application(
        db,
        principal=principal,
        job_id=job_id,
        cover_letter=payload.cover_letter,
        resume_url=payload.resume_url,
    )
    return ApplicationResponse.from_record(record)


@router.get(
    "/me/applications",
    response_model=PaginatedResponse[CandidateApplicationResponse],
    status_code=status.HTTP_200_OK,
)
def list_my_applications(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.CANDIDATE))],
    db: Annotated[DbSession, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = DEFAULT_PAGE,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
) -> PaginatedResponse[CandidateApplicationResponse]:
    """List the authenticated candidate's own submitted applications."""
    result = use_cases.list_my_applications(
        db,
        principal=principal,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse(
        items=[CandidateApplicationResponse.from_item(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.get(
    "/jobs/{job_id}/applications",
    response_model=PaginatedResponse[EmployerApplicationResponse],
    status_code=status.HTTP_200_OK,
)
def list_job_applicants(
    job_id: int,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.EMPLOYER))],
    db: Annotated[DbSession, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = DEFAULT_PAGE,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
) -> PaginatedResponse[EmployerApplicationResponse]:
    """List applicants for an employer-owned job posting (published or closed)."""
    result = use_cases.list_applicants_for_job(
        db,
        principal=principal,
        job_id=job_id,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse(
        items=[EmployerApplicationResponse.from_item(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.patch(
    "/applications/{application_id}/status",
    response_model=ApplicationResponse,
    status_code=status.HTTP_200_OK,
)
def update_application_status(
    application_id: int,
    payload: ApplicationStatusUpdateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_roles(UserRole.EMPLOYER))],
    db: Annotated[DbSession, Depends(get_db)],
) -> ApplicationResponse:
    """Update the review status of an application for an employer-owned job."""
    record = use_cases.update_application_status(
        db,
        principal=principal,
        application_id=application_id,
        status=payload.status,
    )
    return ApplicationResponse.from_record(record)
