from app.accounts import User
from app.applications import ApplicantPage, Application, ApplicationStatus, Submission, TrackedApplication
from app.data import applications, jobs
from app.data.database import transaction
from app.pagination import Page, PageQuery
from app.services.accounts import PermissionDenied, require_role
from app.services.jobs import JobNotFound


class ApplicationConflict(Exception):
    pass


class ApplicationNotFound(Exception):
    pass


def submit(user: User, job_id: int, form: Submission) -> Application:
    require_role(user, "Candidate")
    with transaction() as conn:
        status = applications.lock_job_status(conn, job_id)
        if status is None:
            raise JobNotFound
        if status != "Published":
            raise ApplicationConflict("This job is closed and no longer accepts applications.")
        saved = applications.insert_application(conn, job_id, user.id, form)
        if saved is None:
            raise ApplicationConflict("You have already applied for this job.")
        return saved


def mine(user: User, query: PageQuery) -> Page[TrackedApplication]:
    require_role(user, "Candidate")
    return applications.for_candidate(user.id, query)


def applicants(user: User, job_id: int, query: PageQuery) -> ApplicantPage:
    require_role(user, "Employer")
    job = jobs.find_job(job_id)
    if job is None:
        raise JobNotFound
    if job.employer_id != user.id:
        raise PermissionDenied("Only the employer who owns this job can view its applicants.")
    return applications.for_employer(job_id, user.id, job.title, query)


def review(user: User, application_id: int, status: ApplicationStatus) -> Application:
    require_role(user, "Employer")
    saved = applications.update_owned_status(application_id, user.id, status)
    if saved is not None:
        return saved
    if not applications.exists(application_id):
        raise ApplicationNotFound
    raise PermissionDenied("Only the employer who owns the job can review this application.")
