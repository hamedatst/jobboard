from fastapi import HTTPException

from identity.public import user_emails
from jobs.public import job_titles, owned_job, require_open_for_submission
from shared.database import connect
from shared.pagination import Page, Pagination

from . import repository
from .types import (
    Applicant,
    ApplicantPage,
    Application,
    CandidateApplication,
    Status,
    Submission,
)


def submit(job_id: int, candidate_id: int, body: Submission) -> Application:
    with connect() as transaction:
        require_open_for_submission(job_id, transaction)
        application = repository.insert(transaction, job_id, candidate_id, body)
        if application is None:
            raise HTTPException(409, "You have already applied for this job.")
        return application


def tracking(candidate_id: int, paging: Pagination) -> Page[CandidateApplication]:
    page = repository.for_candidate(candidate_id, paging)
    titles = job_titles({item.job_id for item in page.items})
    items = [
        CandidateApplication(**item.model_dump(), job_title=titles[item.job_id])
        for item in page.items
    ]
    return Page[CandidateApplication](items=items, **page.model_dump(exclude={"items"}))


def applicants(job_id: int, employer_id: int, paging: Pagination) -> ApplicantPage:
    job = owned_job(job_id, employer_id)
    page = repository.for_job(job_id, paging)
    emails = user_emails({item.candidate_id for item in page.items})
    items = [
        Applicant(**item.model_dump(), candidate_email=emails[item.candidate_id])
        for item in page.items
    ]
    return ApplicantPage(
        job_title=job.title, items=items, **page.model_dump(exclude={"items"})
    )


def review(application_id: int, employer_id: int, status: Status) -> Application:
    job_id = repository.job_for_application(application_id)
    if job_id is None:
        raise HTTPException(404, "Application not found.")
    owned_job(job_id, employer_id)
    return repository.update_status(application_id, job_id, status)
