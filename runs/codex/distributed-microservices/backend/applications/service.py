from uuid import UUID

from fastapi import HTTPException

from shared.pagination import Pagination

from . import repository
from .models import Status, Submission


def submit(job_id: UUID, candidate_id: UUID, details: Submission):
    with repository.connect() as db:
        repository.await_projection(db, candidate_id)
        job = repository.job(db, job_id, lock=True)
        if job is None:
            raise HTTPException(404, "Job not found")
        if job["status"] != "Published":
            raise HTTPException(409, "This job is closed")
        application = repository.insert(db, job_id, candidate_id, details)
        if application is None:
            raise HTTPException(409, "You have already applied for this job")
        return application


def tracking(candidate_id: UUID, paging: Pagination):
    with repository.connect() as db:
        repository.begin_list(db)
        return repository.tracked(db, candidate_id, paging)


def require_owner(record, employer_id: UUID, resource: str):
    if record is None:
        raise HTTPException(404, f"{resource} not found")
    if record["employer_id"] != employer_id:
        raise HTTPException(403, "This job belongs to another employer")


def applicants(job_id: UUID, employer_id: UUID, paging: Pagination):
    with repository.connect() as db:
        # A dashboard can be opened immediately after publishing a new posting.
        with db.transaction():
            if repository.job(db, job_id) is None:
                repository.await_projection(db)
        repository.begin_list(db)
        job = repository.job(db, job_id)
        require_owner(job, employer_id, "Job")
        return {**repository.applicants(db, job_id, paging), "job_title": job["title"]}


def review(application_id: UUID, employer_id: UUID, status: Status):
    with repository.connect() as db:
        require_owner(
            repository.review_target(db, application_id), employer_id, "Application"
        )
        return repository.update_status(db, application_id, status)
