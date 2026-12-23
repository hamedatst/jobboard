"""Application endpoints: submission, candidate tracking, applicant listing, status updates.

Handlers only translate between HTTP and the service layer, which enforces the rules.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Path, Query, status

from app.api.dependencies import ApplicationServiceDep, CurrentPrincipal
from app.schemas.applications import (
    MAX_ID,
    ApplicantPageResponse,
    ApplicantResponse,
    ApplicationCreateRequest,
    ApplicationResponse,
    ApplicationStatusUpdateRequest,
    CandidateApplicationPageResponse,
    CandidateApplicationResponse,
    OwnApplicationsParams,
    PageParams,
)

JobId = Annotated[int, Path(ge=1, le=MAX_ID)]
ApplicationId = Annotated[int, Path(ge=1, le=MAX_ID)]

UNAUTHORIZED: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Missing or invalid access token"},
}

jobs_router = APIRouter(prefix="/api/jobs", tags=["applications"])
me_router = APIRouter(prefix="/api/me", tags=["applications"])
applications_router = APIRouter(prefix="/api/applications", tags=["applications"])


@jobs_router.post(
    "/{job_id}/applications",
    status_code=status.HTTP_201_CREATED,
    responses=UNAUTHORIZED
    | {
        status.HTTP_403_FORBIDDEN: {"description": "Not a candidate"},
        status.HTTP_404_NOT_FOUND: {"description": "No such job"},
        status.HTTP_409_CONFLICT: {"description": "Already applied, or the job is closed"},
    },
)
async def submit_application(
    job_id: JobId,
    payload: ApplicationCreateRequest,
    actor: CurrentPrincipal,
    applications: ApplicationServiceDep,
) -> ApplicationResponse:
    """Apply for a published job (candidates only, once per job)."""
    application = await applications.submit(actor, job_id, payload.to_submission())
    return ApplicationResponse.from_application(application)


@jobs_router.get(
    "/{job_id}/applications",
    responses=UNAUTHORIZED
    | {
        status.HTTP_403_FORBIDDEN: {"description": "Not the employer who owns the job"},
        status.HTTP_404_NOT_FOUND: {"description": "No such job"},
    },
)
async def list_job_applications(
    job_id: JobId,
    params: Annotated[PageParams, Query()],
    actor: CurrentPrincipal,
    applications: ApplicationServiceDep,
) -> ApplicantPageResponse:
    """The job's applications with each applicant's email, newest first (job owner only)."""
    page = await applications.list_for_job(actor, job_id, params.to_page_request())
    return ApplicantPageResponse(
        items=[ApplicantResponse.from_row(row) for row in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


@me_router.get(
    "/applications",
    responses=UNAUTHORIZED | {status.HTTP_403_FORBIDDEN: {"description": "Not a candidate"}},
)
async def list_own_applications(
    params: Annotated[OwnApplicationsParams, Query()],
    actor: CurrentPrincipal,
    applications: ApplicationServiceDep,
) -> CandidateApplicationPageResponse:
    """The caller's applications with their job titles, newest first (candidates only)."""
    page = await applications.list_own(actor, params.to_page_request(), job_id=params.job_id)
    return CandidateApplicationPageResponse(
        items=[CandidateApplicationResponse.from_row(row) for row in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


@applications_router.patch(
    "/{application_id}/status",
    responses=UNAUTHORIZED
    | {
        status.HTTP_403_FORBIDDEN: {"description": "Not the employer who owns the job"},
        status.HTTP_404_NOT_FOUND: {"description": "No such application"},
    },
)
async def update_application_status(
    application_id: ApplicationId,
    payload: ApplicationStatusUpdateRequest,
    actor: CurrentPrincipal,
    applications: ApplicationServiceDep,
) -> ApplicationResponse:
    """Set the status to Submitted, Reviewed or Rejected (the job owner only)."""
    application = await applications.update_status(actor, application_id, payload.status)
    return ApplicationResponse.from_application(application)
