from app.applications import (
    ApplicantPage,
    Application,
    CandidatePage,
    StatusUpdate,
    Submission,
)
from app.data import applications
from app.jobs import Pagination
from app.services.accounts import Forbidden, User
from app.services.jobs import JobNotFound, owned_job


class JobClosed(Exception):
    pass


class AlreadyApplied(Exception):
    pass


class ApplicationNotFound(Exception):
    pass


def submit(candidate: User, job_id: int, body: Submission) -> Application:
    job_status, application = applications.insert_if_published(
        job_id, candidate.id, body
    )
    if job_status is None:
        raise JobNotFound
    if job_status == "Closed":
        raise JobClosed
    if application is None:
        raise AlreadyApplied
    return application


def mine(candidate: User, pagination: Pagination) -> CandidatePage:
    return applications.for_candidate(candidate.id, pagination)


def applicants(employer: User, job_id: int, pagination: Pagination) -> ApplicantPage:
    job = owned_job(employer, job_id)
    items, total = applications.for_job(job_id, employer.id, pagination)
    return ApplicantPage(
        job_title=job.title, items=items, total=total, **pagination.model_dump()
    )


def review(employer: User, application_id: int, body: StatusUpdate) -> Application:
    owner = applications.employer_for(application_id)
    if owner is None:
        raise ApplicationNotFound
    if owner != employer.id:
        raise Forbidden
    application = applications.update_status(application_id, employer.id, body.status)
    if application is None:
        raise ApplicationNotFound
    return application
