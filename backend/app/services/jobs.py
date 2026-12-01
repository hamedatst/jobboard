from app.accounts import User
from app.data import jobs
from app.jobs import Job, JobCreate, JobPage, JobPatch, JobSearch, PageQuery


class JobNotFound(Exception):
    pass


class JobPermissionDenied(Exception):
    pass


def require_employer(user: User) -> None:
    if user.role != "Employer":
        raise JobPermissionDenied("An employer account is required.")


def create(user: User, posting: JobCreate) -> Job:
    require_employer(user)
    return jobs.insert_job(user.id, posting)


def edit(user: User, job_id: int, changes: JobPatch) -> Job:
    require_employer(user)
    updated = jobs.update_owned_job(job_id, user.id, changes)
    if updated is not None:
        return updated
    if jobs.find_job(job_id) is None:
        raise JobNotFound
    raise JobPermissionDenied("Only the employer who owns this job can change it.")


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
    require_employer(user)
    return jobs.list_owned(user.id, query)
