"""HTTP routes for application submission, tracking, and employer review."""

from fastapi import APIRouter, Depends, Query, status

from app.api.dependencies import get_application_service, require_candidate, require_employer
from app.api.schemas.application import (
    ApplicationCreateRequest,
    ApplicationResponse,
    ApplicationStatusUpdateRequest,
    CandidateApplicationListResponse,
    CandidateApplicationResponse,
    EmployerApplicantListResponse,
    EmployerApplicantResponse,
)
from app.services.application_service import (
    ApplicationRecord,
    ApplicationService,
    CandidateApplicationRecord,
    EmployerApplicantRecord,
)
from app.services.auth_service import AuthenticatedUser

router = APIRouter(tags=["applications"])


def _to_application_response(record: ApplicationRecord) -> ApplicationResponse:
    return ApplicationResponse(
        id=record.id,
        job_id=record.job_id,
        candidate_id=record.candidate_id,
        cover_letter=record.cover_letter,
        resume_url=record.resume_url,
        status=record.status.value,
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


def _to_candidate_response(record: CandidateApplicationRecord) -> CandidateApplicationResponse:
    return CandidateApplicationResponse(
        id=record.id,
        job_id=record.job_id,
        candidate_id=record.candidate_id,
        job_title=record.job_title,
        company_name=record.company_name,
        job_status=record.job_status.value,
        cover_letter=record.cover_letter,
        resume_url=record.resume_url,
        status=record.status.value,
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


def _to_employer_response(record: EmployerApplicantRecord) -> EmployerApplicantResponse:
    return EmployerApplicantResponse(
        id=record.id,
        job_id=record.job_id,
        candidate_id=record.candidate_id,
        candidate_email=record.candidate_email,
        cover_letter=record.cover_letter,
        resume_url=record.resume_url,
        status=record.status.value,
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


@router.post(
    "/jobs/{job_id}/applications",
    response_model=ApplicationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit an application for a published job (Candidate only)",
    responses={
        status.HTTP_201_CREATED: {"description": "Application submitted successfully."},
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Candidate role required."},
        status.HTTP_404_NOT_FOUND: {"description": "Job not found."},
        status.HTTP_409_CONFLICT: {"description": "Duplicate application or job is closed."},
        422: {"description": "Invalid application fields."},
    },
)
def submit_application(
    job_id: int,
    payload: ApplicationCreateRequest,
    current_candidate: AuthenticatedUser = Depends(require_candidate),
    application_service: ApplicationService = Depends(get_application_service),
) -> ApplicationResponse:
    """Submit a new application as an authenticated Candidate."""
    created = application_service.submit_application(
        job_id=job_id,
        candidate=current_candidate,
        cover_letter=payload.cover_letter,
        resume_url=payload.resume_url,
    )
    return _to_application_response(created)


@router.get(
    "/me/applications",
    response_model=CandidateApplicationListResponse,
    status_code=status.HTTP_200_OK,
    summary="List authenticated candidate's own applications",
    responses={
        status.HTTP_200_OK: {"description": "Candidate applications retrieved."},
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Candidate role required."},
    },
)
def list_my_applications(
    page: int = Query(default=1, ge=1, description="Page number starting at 1"),
    page_size: int = Query(default=10, ge=1, le=100, description="Records per page"),
    current_candidate: AuthenticatedUser = Depends(require_candidate),
    application_service: ApplicationService = Depends(get_application_service),
) -> CandidateApplicationListResponse:
    """Return paginated applications submitted by the authenticated Candidate."""
    result = application_service.list_candidate_applications(
        candidate=current_candidate,
        page=page,
        page_size=page_size,
    )
    return CandidateApplicationListResponse(
        items=[_to_candidate_response(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.get(
    "/jobs/{job_id}/applications",
    response_model=EmployerApplicantListResponse,
    status_code=status.HTTP_200_OK,
    summary="List applicants for an employer-owned job",
    responses={
        status.HTTP_200_OK: {"description": "Job applicants retrieved."},
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Employer role and job ownership required."},
        status.HTTP_404_NOT_FOUND: {"description": "Job not found."},
    },
)
def list_job_applicants(
    job_id: int,
    page: int = Query(default=1, ge=1, description="Page number starting at 1"),
    page_size: int = Query(default=10, ge=1, le=100, description="Records per page"),
    current_employer: AuthenticatedUser = Depends(require_employer),
    application_service: ApplicationService = Depends(get_application_service),
) -> EmployerApplicantListResponse:
    """Return paginated applicants for a job owned by the authenticated Employer."""
    result = application_service.list_job_applicants(
        job_id=job_id,
        employer=current_employer,
        page=page,
        page_size=page_size,
    )
    return EmployerApplicantListResponse(
        items=[_to_employer_response(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.patch(
    "/applications/{application_id}/status",
    response_model=ApplicationResponse,
    status_code=status.HTTP_200_OK,
    summary="Update application review status (Owning Employer only)",
    responses={
        status.HTTP_200_OK: {"description": "Application status updated."},
        status.HTTP_401_UNAUTHORIZED: {"description": "Authentication required."},
        status.HTTP_403_FORBIDDEN: {"description": "Employer role and job ownership required."},
        status.HTTP_404_NOT_FOUND: {"description": "Application not found."},
        422: {"description": "Invalid status value."},
    },
)
def update_application_status(
    application_id: int,
    payload: ApplicationStatusUpdateRequest,
    current_employer: AuthenticatedUser = Depends(require_employer),
    application_service: ApplicationService = Depends(get_application_service),
) -> ApplicationResponse:
    """Update an application's status to Submitted, Reviewed, or Rejected."""
    updated = application_service.update_application_status(
        application_id=application_id,
        employer=current_employer,
        status=payload.status,
    )
    return _to_application_response(updated)
