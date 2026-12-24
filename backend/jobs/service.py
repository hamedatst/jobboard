"""Use cases of the jobs module (service layer, internal).

Business rules, role checks and ownership checks for job postings live here;
the API layer only translates HTTP to these calls.
"""

from sqlalchemy.orm import Session

from identity.public import Role, User
from jobs.domain import (
    EmployerRoleRequiredError,
    Job,
    JobChanges,
    JobDetails,
    JobNotFoundError,
    JobSearch,
    JobStatus,
    NotJobOwnerError,
)
from jobs.repository import JobRepository
from shared.pagination import Page, PageRequest


class JobService:
    """Job management for employers and public job browsing.

    The session is the unit of work: this service decides when to commit.
    """

    def __init__(self, session: Session) -> None:
        self._session = session
        self._jobs = JobRepository(session)

    # --- Permissions -----------------------------------------------------------

    def ensure_employer(self, user: User) -> None:
        """Only employer accounts may create, edit, close or list their jobs."""
        if user.role is not Role.EMPLOYER:
            raise EmployerRoleRequiredError

    def get_owned_job(self, employer: User, job_id: int) -> Job:
        """The job ``job_id`` if ``employer`` owns it; 404 if missing, 403 if not owned."""
        self.ensure_employer(employer)
        job = self._jobs.get(job_id)
        if job is None:
            raise JobNotFoundError
        if job.employer_id != employer.id:
            raise NotJobOwnerError
        return job

    # --- Employer use cases --------------------------------------------------

    def create_job(
        self, employer: User, details: JobDetails, status: JobStatus = JobStatus.PUBLISHED
    ) -> Job:
        """Create a job owned by ``employer``; new jobs are published by default."""
        self.ensure_employer(employer)
        job = self._jobs.add(employer.id, details, status)
        self._session.commit()
        return job

    def update_job(self, employer: User, job_id: int, changes: JobChanges) -> Job:
        """Edit, close or reopen an owned job. Applications are never affected."""
        self.get_owned_job(employer, job_id)
        job = self._jobs.update(job_id, changes)
        self._session.commit()
        return job

    def list_employer_jobs(self, employer: User, request: PageRequest) -> Page[Job]:
        """The employer's own jobs, published and closed, newest first."""
        self.ensure_employer(employer)
        return self._jobs.list_by_employer(employer.id, request)

    # --- Public use cases ----------------------------------------------------

    def search_published_jobs(self, criteria: JobSearch, request: PageRequest) -> Page[Job]:
        """Published jobs matching all criteria, newest first."""
        return self._jobs.search_published(criteria, request)

    def get_visible_job(self, job_id: int, viewer: User | None) -> Job:
        """A published job, or a closed job viewed by its employer; otherwise 404.

        Closed jobs are removed from public view, so their existence is not
        revealed to anyone but the owner.
        """
        job = self._jobs.get(job_id)
        if job is None:
            raise JobNotFoundError
        if job.is_published or (viewer is not None and viewer.id == job.employer_id):
            return job
        raise JobNotFoundError
