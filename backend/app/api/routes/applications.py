"""Application endpoints: submission, candidate tracking, and employer review."""

from fastapi import APIRouter, status

from app.api.dependencies import ApplicationServiceDep, CurrentUser
from app.api.params import (
    UNAUTHENTICATED,
    ApplicationId,
    JobId,
    PageNumber,
    PageSize,
    error_response,
)
from app.domain.applications import CandidateApplication, JobApplicant
from app.domain.pagination import DEFAULT_PAGE_SIZE, PageRequest
from app.schemas.applications import (
    ApplicationCreateRequest,
    ApplicationResponse,
    ApplicationStatusUpdateRequest,
    CandidateApplicationListResponse,
    CandidateApplicationResponse,
    JobApplicantListResponse,
    JobApplicantResponse,
)

router = APIRouter(tags=["applications"])


def _candidate_item(item: CandidateApplication) -> CandidateApplicationResponse:
    base = ApplicationResponse.model_validate(item.application)
    return CandidateApplicationResponse(
        **base.model_dump(),
        job_title=item.job_title,
        job_company_name=item.job_company_name,
        job_status=item.job_status,
    )


def _applicant_item(item: JobApplicant) -> JobApplicantResponse:
    base = ApplicationResponse.model_validate(item.application)
    return JobApplicantResponse(**base.model_dump(), candidate_email=item.candidate_email)


@router.post(
    "/jobs/{job_id}/applications",
    status_code=status.HTTP_201_CREATED,
    summary="Apply for a published job",
    responses={
        401: UNAUTHENTICATED,
        403: error_response("Only candidates may apply."),
        404: error_response("The job does not exist."),
        409: error_response("The job is closed, or the candidate has already applied."),
    },
)
def submit_application(
    job_id: JobId,
    payload: ApplicationCreateRequest,
    user: CurrentUser,
    service: ApplicationServiceDep,
) -> ApplicationResponse:
    application = service.submit(user, job_id, payload.to_draft())
    return ApplicationResponse.model_validate(application)


@router.get(
    "/me/applications",
    summary="List the candidate's own applications",
    responses={401: UNAUTHENTICATED, 403: error_response("Only candidates have applications.")},
)
def list_my_applications(
    user: CurrentUser,
    service: ApplicationServiceDep,
    page: PageNumber = 1,
    page_size: PageSize = DEFAULT_PAGE_SIZE,
) -> CandidateApplicationListResponse:
    result = service.list_candidate_applications(user, PageRequest(page, page_size))
    return CandidateApplicationListResponse(
        items=[_candidate_item(item) for item in result.items],
        page=page,
        page_size=page_size,
        total=result.total,
    )


@router.get(
    "/jobs/{job_id}/applications",
    summary="List the applicants of an owned job",
    responses={
        401: UNAUTHENTICATED,
        403: error_response("Only the employer who owns the job may see its applicants."),
        404: error_response("The job does not exist."),
    },
)
def list_job_applicants(
    job_id: JobId,
    user: CurrentUser,
    service: ApplicationServiceDep,
    page: PageNumber = 1,
    page_size: PageSize = DEFAULT_PAGE_SIZE,
) -> JobApplicantListResponse:
    result = service.list_job_applicants(user, job_id, PageRequest(page, page_size))
    return JobApplicantListResponse(
        items=[_applicant_item(item) for item in result.items],
        page=page,
        page_size=page_size,
        total=result.total,
    )


@router.patch(
    "/applications/{application_id}/status",
    summary="Update the status of an application to an owned job",
    responses={
        401: UNAUTHENTICATED,
        403: error_response("Only the employer who owns the job may change the status."),
        404: error_response("The application does not exist."),
    },
)
def update_application_status(
    application_id: ApplicationId,
    payload: ApplicationStatusUpdateRequest,
    user: CurrentUser,
    service: ApplicationServiceDep,
) -> ApplicationResponse:
    application = service.update_status(user, application_id, payload.status)
    return ApplicationResponse.model_validate(application)
