from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app.api.dependencies import require_candidate, require_employer
from app.api.schemas import (
    ApplicationCreateRequest,
    ApplicationResponse,
    ApplicationStatusUpdateRequest,
    CandidateApplicationListResponse,
    EmployerApplicationListResponse,
    EmployerApplicationResponse,
)
from app.core.security import AuthenticatedUser
from app.services.applications_service import (
    ApplicationNotFoundError,
    ApplicationsService,
    DuplicateApplicationError,
    JobClosedError,
    JobNotFoundError,
    JobOwnershipError,
)

router = APIRouter(tags=["applications"])


def _get_applications_service(request: Request) -> ApplicationsService:
    return request.app.state.applications_service


ApplicationsServiceDep = Annotated[ApplicationsService, Depends(_get_applications_service)]
CandidateDep = Annotated[AuthenticatedUser, Depends(require_candidate)]
EmployerDep = Annotated[AuthenticatedUser, Depends(require_employer)]


def _parse_uuid(raw_id: str, not_found_message: str) -> UUID:
    try:
        return UUID(raw_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=not_found_message,
        ) from exc


@router.post(
    "/api/jobs/{job_id}/applications",
    response_model=ApplicationResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_application(
    job_id: str,
    payload: ApplicationCreateRequest,
    candidate: CandidateDep,
    service: ApplicationsServiceDep,
) -> ApplicationResponse:
    parsed_job_id = _parse_uuid(job_id, "Job posting not found.")
    try:
        record = service.submit_application(
            job_id=parsed_job_id,
            candidate_id=candidate.user_id,
            candidate_email=candidate.email,
            cover_letter=payload.cover_letter,
            resume_url=payload.resume_url,
        )
    except JobNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (JobClosedError, DuplicateApplicationError) as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return ApplicationResponse.from_record(record)


@router.get(
    "/api/me/applications",
    response_model=CandidateApplicationListResponse,
    status_code=status.HTTP_200_OK,
)
def list_my_applications(
    candidate: CandidateDep,
    service: ApplicationsServiceDep,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> CandidateApplicationListResponse:
    result = service.list_candidate_applications(
        candidate_id=candidate.user_id,
        page=page,
        page_size=page_size,
    )
    return CandidateApplicationListResponse(
        items=[ApplicationResponse.from_record(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.get(
    "/api/jobs/{job_id}/applications",
    response_model=EmployerApplicationListResponse,
    status_code=status.HTTP_200_OK,
)
def list_job_applicants(
    job_id: str,
    employer: EmployerDep,
    service: ApplicationsServiceDep,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> EmployerApplicationListResponse:
    parsed_job_id = _parse_uuid(job_id, "Job posting not found.")
    try:
        result = service.list_job_applicants(
            job_id=parsed_job_id,
            employer_id=employer.user_id,
            page=page,
            page_size=page_size,
        )
    except JobNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except JobOwnershipError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return EmployerApplicationListResponse(
        items=[EmployerApplicationResponse.from_record(item) for item in result.items],
        page=result.page,
        page_size=result.page_size,
        total=result.total,
    )


@router.patch(
    "/api/applications/{application_id}/status",
    response_model=EmployerApplicationResponse,
    status_code=status.HTTP_200_OK,
)
def update_application_status(
    application_id: str,
    payload: ApplicationStatusUpdateRequest,
    employer: EmployerDep,
    service: ApplicationsServiceDep,
) -> EmployerApplicationResponse:
    parsed_id = _parse_uuid(application_id, "Application not found.")
    try:
        record = service.update_application_status(
            application_id=parsed_id,
            employer_id=employer.user_id,
            new_status=payload.status,
        )
    except ApplicationNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except JobOwnershipError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return EmployerApplicationResponse.from_record(record)
