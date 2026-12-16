from app.accounts import User
from app.data import jobs
from app.jobs import Job, JobCreate, JobPage, JobPatch, JobSearch
from app.pagination import PageQuery
from app.services.accounts import PermissionDenied, require_role


class JobNotFound(Exception):
    pass


def create(user: User, posting: JobCreate) -> Job:
    require_role(user, "Employer")
    return jobs.insert_job(user.id, posting)


def edit(user: User, job_id: int, changes: JobPatch) -> Job:
    require_role(user, "Employer")
    updated = jobs.update_owned_job(job_id, user.id, changes)
    if updated is not None:
        return updated
    if jobs.find_job(job_id) is None:
        raise JobNotFound
    raise PermissionDenied("Only the employer who owns this job can change it.")


def details(job_id: int, viewer: User | None) -> Job:
    job = jobs.find_job(job_id)
    if job is None:
        raise JobNotFound
    owns_job = viewer is not None and viewer.role == "Employer" and viewer.id == job.employer_id
    if job.status == "Closed" and not owns_job:
        raise JobNotFound
    return job


def search(query: JobSearch) -> JobPage:
    return jobs.search_published(query)


def owned(user: User, query: PageQuery) -> JobPage:
    require_role(user, "Employer")
    return jobs.list_owned(user.id, query)
