from app.data import jobs
from app.jobs import Job, JobCreate, JobPage, JobUpdate, Pagination, Search
from app.services.accounts import Forbidden, User


class JobNotFound(Exception):
    pass


def search(filters: Search) -> JobPage:
    return jobs.published(filters)


def detail(job_id: int) -> Job:
    job = jobs.find(job_id)
    if job is None or job.status != "Published":
        raise JobNotFound
    return job


def create(employer: User, fields: JobCreate) -> Job:
    return jobs.insert(employer.id, fields)


def employer_jobs(employer: User, pagination: Pagination) -> JobPage:
    return jobs.owned(employer.id, pagination)


def owned_job(employer: User, job_id: int) -> Job:
    job = jobs.find(job_id)
    if job is None:
        raise JobNotFound
    if job.employer_id != employer.id:
        raise Forbidden
    return job


def update(employer: User, job_id: int, fields: JobUpdate) -> Job:
    owned_job(employer, job_id)
    changed = jobs.update(job_id, employer.id, fields)
    if changed is None:
        raise JobNotFound
    return changed
