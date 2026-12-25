from fastapi import HTTPException

from . import repository
from .types import Job, JobUpdate, Status


def published_job(job_id: int) -> Job:
    job = repository.get(job_id)
    if not job or job.status != Status.PUBLISHED:
        raise HTTPException(404, "Job not available.")
    return job


def owned_job(job_id: int, employer_id: int) -> Job:
    job = repository.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found.")
    if job.employer_id != employer_id:
        raise HTTPException(403, "This job belongs to another employer.")
    return job


def edit(job_id: int, employer_id: int, changes: JobUpdate) -> Job:
    job = repository.update(job_id, employer_id, changes)
    if job is None:
        if repository.get(job_id) is None:
            raise HTTPException(404, "Job not found.")
        raise HTTPException(403, "This job belongs to another employer.")
    return job
