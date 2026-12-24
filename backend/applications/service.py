"""Use cases of the applications module (service layer, internal).

Business rules, role checks and ownership checks for applications live here.
Job and account data come from the public interfaces of the jobs and identity
modules; this module reads and writes only its own ``applications`` table.
"""

from sqlalchemy.orm import Session

from applications.domain import (
    Applicant,
    Application,
    ApplicationNotFoundError,
    ApplicationStatus,
    ApplicationSubmission,
    CandidateApplication,
    CandidateRoleRequiredError,
    DuplicateApplicationError,
    EmployerRoleRequiredError,
    JobClosedError,
    JobSummary,
    NotJobOwnerError,
)
from applications.repository import ApplicationRepository
from identity.public import Role, User, UserDirectory
from jobs.public import Job, JobDirectory, JobStatus
from shared.pagination import Page, PageRequest


class ApplicationService:
    """Submission, tracking and review of applications.

    The session is the unit of work: this service decides when to commit. The
    job lookups share the session, so a submission is checked and stored in
    one transaction.
    """

    def __init__(self, session: Session) -> None:
        self._session = session
        self._applications = ApplicationRepository(session)
        self._jobs = JobDirectory(session)
        self._users = UserDirectory(session)

    # --- Permissions -----------------------------------------------------------

    def ensure_candidate(self, user: User) -> None:
        """Only candidates apply for jobs and track their applications."""
        if user.role is not Role.CANDIDATE:
            raise CandidateRoleRequiredError

    def ensure_employer(self, user: User) -> None:
        """Only employers review applications."""
        if user.role is not Role.EMPLOYER:
            raise EmployerRoleRequiredError

    def check_can_apply(self, candidate: User, job_id: int) -> Job:
        """The job, if ``candidate`` may apply for it now.

        Raises 403 for non-candidates, 404 for a missing job, 409 for a closed
        job and 409 if the candidate has already applied.
        """
        self.ensure_candidate(candidate)
        job = self._jobs.get(job_id)
        if job.status is not JobStatus.PUBLISHED:
            raise JobClosedError
        if self._applications.exists(job.id, candidate.id):
            raise DuplicateApplicationError
        return job

    def get_owned_job(self, employer: User, job_id: int) -> Job:
        """The job ``job_id`` if ``employer`` owns it; 403 otherwise, 404 if missing."""
        self.ensure_employer(employer)
        job = self._jobs.get(job_id)
        if job.employer_id != employer.id:
            raise NotJobOwnerError
        return job

    def get_reviewable_application(self, employer: User, application_id: int) -> Application:
        """An application for one of ``employer``'s jobs; 403 otherwise, 404 if missing."""
        self.ensure_employer(employer)
        application = self._applications.get(application_id)
        if application is None:
            raise ApplicationNotFoundError
        self.get_owned_job(employer, application.job_id)
        return application

    # --- Candidate use cases ---------------------------------------------------

    def submit(
        self, candidate: User, job_id: int, submission: ApplicationSubmission
    ) -> Application:
        """Apply for a published job; the application starts as ``Submitted``."""
        job = self.check_can_apply(candidate, job_id)
        application = self._applications.add(job.id, candidate.id, submission)
        self._session.commit()
        return application

    def list_candidate_applications(
        self, candidate: User, request: PageRequest, job_id: int | None = None
    ) -> Page[CandidateApplication]:
        """The candidate's own applications with their jobs, newest first.

        Applications for closed jobs are included: closing a job never removes
        its applications.
        """
        self.ensure_candidate(candidate)
        page = self._applications.list_by_candidate(candidate.id, request, job_id)
        jobs = self._jobs.get_many({application.job_id for application in page.items})
        return Page(
            items=[
                CandidateApplication(
                    application=application, job=_summary(jobs[application.job_id])
                )
                for application in page.items
            ],
            page=page.page,
            page_size=page.page_size,
            total=page.total,
        )

    # --- Employer use cases ----------------------------------------------------

    def list_job_applicants(
        self, employer: User, job_id: int, request: PageRequest
    ) -> Page[Applicant]:
        """Applications for one of the employer's jobs (also when closed), newest first."""
        job = self.get_owned_job(employer, job_id)
        page = self._applications.list_by_job(job.id, request)
        candidates = self._users.get_many({application.candidate_id for application in page.items})
        return Page(
            items=[
                Applicant(
                    application=application,
                    candidate_email=candidates[application.candidate_id].email,
                )
                for application in page.items
            ],
            page=page.page,
            page_size=page.page_size,
            total=page.total,
        )

    def update_status(
        self, employer: User, application_id: int, status: ApplicationStatus
    ) -> Application:
        """Set the status of an application for one of the employer's jobs."""
        self.get_reviewable_application(employer, application_id)
        application = self._applications.update_status(application_id, status)
        self._session.commit()
        return application


def _summary(job: Job) -> JobSummary:
    return JobSummary(title=job.title, company_name=job.company_name, status=job.status)
