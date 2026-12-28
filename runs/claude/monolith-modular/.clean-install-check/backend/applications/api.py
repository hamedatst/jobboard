"""HTTP endpoints of the applications module (API layer, internal).

Role, ownership and state checks are decided by the service layer. They are
invoked from request dependencies, which FastAPI resolves before validating
the request body, so a request that cannot succeed is answered with
401/403/404/409 regardless of its body.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from applications.domain import Applicant, CandidateApplication
from applications.schemas import (
    ApplicantResponse,
    ApplicationCreateRequest,
    ApplicationResponse,
    ApplicationStatusUpdateRequest,
    CandidateApplicationResponse,
)
from applications.service import ApplicationService
from identity.public import CurrentUser, User
from shared.database import get_session
from shared.pagination import Page, PageRequest, PageResponse, page_request

router = APIRouter(tags=["applications"])

# Identifiers are 32-bit integers in the database.
MAX_ID = 2**31 - 1


def get_application_service(
    session: Annotated[Session, Depends(get_session)],
) -> ApplicationService:
    return ApplicationService(session)


ApplicationServiceDep = Annotated[ApplicationService, Depends(get_application_service)]
Pagination = Annotated[PageRequest, Depends(page_request)]


def require_candidate(user: CurrentUser, service: ApplicationServiceDep) -> User:
    service.ensure_candidate(user)
    return user


Candidate = Annotated[User, Depends(require_candidate)]


def require_open_job(job_id: int, candidate: Candidate, service: ApplicationServiceDep) -> User:
    service.check_can_apply(candidate, job_id)
    return candidate


OpenJobCandidate = Annotated[User, Depends(require_open_job)]


def require_job_owner(job_id: int, user: CurrentUser, service: ApplicationServiceDep) -> User:
    service.get_owned_job(user, job_id)
    return user


JobOwner = Annotated[User, Depends(require_job_owner)]


def require_reviewer(
    application_id: int, user: CurrentUser, service: ApplicationServiceDep
) -> User:
    service.get_reviewable_application(user, application_id)
    return user


Reviewer = Annotated[User, Depends(require_reviewer)]

ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Not authenticated"},
    status.HTTP_403_FORBIDDEN: {"description": "Wrong role, or not the job's employer"},
}


def _candidate_page(page: Page[CandidateApplication]) -> PageResponse[CandidateApplicationResponse]:
    return PageResponse[CandidateApplicationResponse](
        items=[
            CandidateApplicationResponse.from_candidate_application(item) for item in page.items
        ],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


def _applicant_page(page: Page[Applicant]) -> PageResponse[ApplicantResponse]:
    return PageResponse[ApplicantResponse](
        items=[ApplicantResponse.from_applicant(item) for item in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


@router.post(
    "/jobs/{job_id}/applications",
    status_code=status.HTTP_201_CREATED,
    summary="Submit an application",
    responses={
        **ERROR_RESPONSES,
        status.HTTP_404_NOT_FOUND: {"description": "Job not found"},
        status.HTTP_409_CONFLICT: {"description": "Job closed, or already applied"},
    },
)
def submit_application(
    job_id: int,
    candidate: OpenJobCandidate,
    payload: ApplicationCreateRequest,
    service: ApplicationServiceDep,
) -> ApplicationResponse:
    application = service.submit(candidate, job_id, payload.to_submission())
    return ApplicationResponse.from_application(application)


@router.get(
    "/me/applications",
    summary="List the candidate's applications",
    responses=ERROR_RESPONSES,
)
def list_my_applications(
    candidate: Candidate,
    pagination: Pagination,
    service: ApplicationServiceDep,
    job_id: Annotated[
        int | None,
        Query(ge=1, le=MAX_ID, description="Only the application for this job, if any."),
    ] = None,
) -> PageResponse[CandidateApplicationResponse]:
    """The candidate's own applications with job title, newest first."""
    return _candidate_page(service.list_candidate_applications(candidate, pagination, job_id))


@router.get(
    "/jobs/{job_id}/applications",
    summary="List the applicants of an owned job",
    responses={**ERROR_RESPONSES, status.HTTP_404_NOT_FOUND: {"description": "Job not found"}},
)
def list_job_applicants(
    job_id: int, owner: JobOwner, pagination: Pagination, service: ApplicationServiceDep
) -> PageResponse[ApplicantResponse]:
    """Applications for the job with the candidates' email addresses, newest first."""
    return _applicant_page(service.list_job_applicants(owner, job_id, pagination))


@router.patch(
    "/applications/{application_id}/status",
    summary="Update the status of an application",
    responses={
        **ERROR_RESPONSES,
        status.HTTP_404_NOT_FOUND: {"description": "Application not found"},
    },
)
def update_application_status(
    application_id: int,
    reviewer: Reviewer,
    payload: ApplicationStatusUpdateRequest,
    service: ApplicationServiceDep,
) -> ApplicationResponse:
    application = service.update_status(reviewer, application_id, payload.status)
    return ApplicationResponse.from_application(application)
