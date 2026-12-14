"""Job application submission, tracking, and employer review API routes."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.api.dependencies import (
    ApplicationServiceDep,
    RequireCandidateDep,
    RequireEmployerDep,
)
from app.api.schemas.application import (
    ApplicationCreateRequest,
    ApplicationResponse,
    ApplicationStatusUpdateRequest,
    CandidateApplicationItem,
    CandidateApplicationListResponse,
    EmployerApplicationItem,
    EmployerApplicationListResponse,
)
from app.db.models import ApplicationStatus, JobStatus
from app.services.exceptions import (
    AuthorizationError,
    DuplicateApplicationError,
    JobClosedError,
    ResourceNotFoundError,
)

router = APIRouter(tags=["applications"])


@router.post(
    "/jobs/{job_id}/applications",
    response_model=ApplicationResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Candidate role required."},
        status.HTTP_404_NOT_FOUND: {"description": "Job posting not found."},
        status.HTTP_409_CONFLICT: {
            "description": "Job is closed or candidate already applied.",
        },
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid application fields."},
    },
    summary="Submit an application for a published job",
)
def submit_application(
    job_id: int,
    payload: ApplicationCreateRequest,
    candidate: RequireCandidateDep,
    application_service: ApplicationServiceDep,
) -> ApplicationResponse:
    """Submit a new application as an authenticated Candidate."""
    try:
        application = application_service.submit_application(
            job_id=job_id,
            candidate=candidate,
            cover_letter=payload.cover_letter,
            resume_url=payload.resume_url,
        )
    except ResourceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except (JobClosedError, DuplicateApplicationError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except AuthorizationError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    return ApplicationResponse.model_validate(application)


@router.get(
    "/me/applications",
    response_model=CandidateApplicationListResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Candidate role required."},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid pagination query."},
    },
    summary="List applications submitted by the current candidate",
)
def list_my_applications(
    candidate: RequireCandidateDep,
    application_service: ApplicationServiceDep,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> CandidateApplicationListResponse:
    """Return paginated applications submitted by the authenticated candidate."""
    try:
        result = application_service.list_candidate_applications(
            candidate=candidate,
            page=page,
            page_size=page_size,
        )
    except AuthorizationError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc

    items = [
        CandidateApplicationItem(
            id=record.application.id,
            job_id=record.application.job_id,
            candidate_id=record.application.candidate_id,
            cover_letter=record.application.cover_letter,
            resume_url=record.application.resume_url,
            status=ApplicationStatus(record.application.status),
            created_at=record.application.created_at,
            updated_at=record.application.updated_at,
            job_title=record.job_title,
            company_name=record.company_name,
            job_status=JobStatus(record.job_status),
        )
        for record in result.items
    ]
    return CandidateApplicationListResponse(
        items=items,
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.get(
    "/jobs/{job_id}/applications",
    response_model=EmployerApplicationListResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Not authorized to view applicants."},
        status.HTTP_404_NOT_FOUND: {"description": "Job posting not found."},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid pagination query."},
    },
    summary="List applicants for an employer-owned job posting",
)
def list_job_applications(
    job_id: int,
    employer: RequireEmployerDep,
    application_service: ApplicationServiceDep,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> EmployerApplicationListResponse:
    """Return paginated applicants for a job owned by the authenticated employer."""
    try:
        result = application_service.list_job_applications(
            job_id=job_id,
            employer=employer,
            page=page,
            page_size=page_size,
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

    items = [
        EmployerApplicationItem(
            id=record.application.id,
            job_id=record.application.job_id,
            candidate_id=record.application.candidate_id,
            cover_letter=record.application.cover_letter,
            resume_url=record.application.resume_url,
            status=ApplicationStatus(record.application.status),
            created_at=record.application.created_at,
            updated_at=record.application.updated_at,
            candidate_email=record.candidate_email,
        )
        for record in result.items
    ]
    return EmployerApplicationListResponse(
        items=items,
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.patch(
    "/applications/{application_id}/status",
    response_model=ApplicationResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Not authorized to update application."},
        status.HTTP_404_NOT_FOUND: {"description": "Application not found."},
        status.HTTP_422_UNPROCESSABLE_CONTENT: {"description": "Invalid application status."},
    },
    summary="Update the review status of an application",
)
def update_application_status(
    application_id: int,
    payload: ApplicationStatusUpdateRequest,
    employer: RequireEmployerDep,
    application_service: ApplicationServiceDep,
) -> ApplicationResponse:
    """Update an application status when requested by the owning job's employer."""
    try:
        updated = application_service.update_application_status(
            application_id=application_id,
            employer=employer,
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
    return ApplicationResponse.model_validate(updated)
