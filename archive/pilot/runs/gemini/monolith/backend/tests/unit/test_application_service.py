"""Unit tests for ApplicationService business rules, permissions, and ownership."""

import pytest

from app.db.models import (
    Application,
    ApplicationStatus,
    EmploymentType,
    Job,
    JobStatus,
    User,
    UserRole,
    WorkMode,
    utc_now,
)
from app.repositories.application_repository import (
    CandidateApplicationRecord,
    EmployerApplicationRecord,
)
from app.services.application_service import ApplicationService
from app.services.exceptions import (
    AuthorizationError,
    DuplicateApplicationError,
    JobClosedError,
    ResourceNotFoundError,
)
from tests.unit.test_job_service import _InMemoryJobRepository


class _InMemoryApplicationRepository:
    def __init__(self, jobs: _InMemoryJobRepository, users: dict[int, User]) -> None:
        self._apps: dict[int, Application] = {}
        self._next_id = 1
        self._jobs = jobs
        self._users = users

    def get_by_id(self, application_id: int) -> Application | None:
        return self._apps.get(application_id)

    def get_by_job_and_candidate(self, job_id: int, candidate_id: int) -> Application | None:
        for app in self._apps.values():
            if app.job_id == job_id and app.candidate_id == candidate_id:
                return app
        return None

    def create_application(
        self,
        *,
        job_id: int,
        candidate_id: int,
        cover_letter: str,
        resume_url: str | None,
    ) -> Application:
        now = utc_now()
        app = Application(
            id=self._next_id,
            job_id=job_id,
            candidate_id=candidate_id,
            cover_letter=cover_letter,
            resume_url=resume_url,
            status=ApplicationStatus.SUBMITTED.value,
            created_at=now,
            updated_at=now,
        )
        self._apps[self._next_id] = app
        self._next_id += 1
        return app

    def list_by_candidate(
        self,
        *,
        candidate_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[CandidateApplicationRecord], int]:
        items: list[CandidateApplicationRecord] = []
        for app in sorted(
            self._apps.values(),
            key=lambda a: (a.created_at, a.id),
            reverse=True,
        ):
            if app.candidate_id == candidate_id:
                job = self._jobs.get_by_id(app.job_id)
                assert job is not None
                items.append(
                    CandidateApplicationRecord(
                        application=app,
                        job_title=job.title,
                        company_name=job.company_name,
                        job_status=job.status,
                    )
                )
        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def list_by_job(
        self,
        *,
        job_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[EmployerApplicationRecord], int]:
        items: list[EmployerApplicationRecord] = []
        for app in sorted(
            self._apps.values(),
            key=lambda a: (a.created_at, a.id),
            reverse=True,
        ):
            if app.job_id == job_id:
                user = self._users[app.candidate_id]
                items.append(
                    EmployerApplicationRecord(
                        application=app,
                        candidate_email=user.email,
                    )
                )
        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def update_status(
        self,
        application: Application,
        status: ApplicationStatus,
    ) -> Application:
        application.status = status.value
        application.updated_at = utc_now()
        return application


def _build_fixture() -> tuple[
    ApplicationService,
    _InMemoryJobRepository,
    User,
    User,
    User,
    Job,
]:
    owner = User(id=1, email="owner@example.test", password_hash="h", role=UserRole.EMPLOYER.value)
    other_emp = User(
        id=2, email="other@example.test", password_hash="h", role=UserRole.EMPLOYER.value
    )
    cand = User(id=3, email="cand@example.test", password_hash="h", role=UserRole.CANDIDATE.value)
    users = {1: owner, 2: other_emp, 3: cand}

    job_repo = _InMemoryJobRepository()
    job = job_repo.create_job(
        employer_id=owner.id,
        title="Backend Engineer",
        company_name="Acme",
        description="Build reliable recruitment APIs and PostgreSQL data models.",
        location="Berlin",
        work_mode=WorkMode.HYBRID,
        employment_type=EmploymentType.FULL_TIME,
    )
    app_repo = _InMemoryApplicationRepository(jobs=job_repo, users=users)
    service = ApplicationService(application_repository=app_repo, job_repository=job_repo)
    return service, job_repo, owner, other_emp, cand, job


def test_submit_application_enforces_candidate_role_open_job_and_uniqueness() -> None:
    service, job_repo, owner, _, cand, job = _build_fixture()

    with pytest.raises(AuthorizationError):
        service.submit_application(
            job_id=job.id,
            candidate=owner,
            cover_letter="Employer cannot submit an application for a job.",
        )

    with pytest.raises(ResourceNotFoundError):
        service.submit_application(
            job_id=999,
            candidate=cand,
            cover_letter="Applying to a nonexistent job posting identifier.",
        )

    created = service.submit_application(
        job_id=job.id,
        candidate=cand,
        cover_letter="I have strong experience building FastAPI and React applications.",
        resume_url="https://example.test/cv.pdf",
    )
    assert created.status == ApplicationStatus.SUBMITTED.value

    with pytest.raises(DuplicateApplicationError):
        service.submit_application(
            job_id=job.id,
            candidate=cand,
            cover_letter="Attempting a duplicate application to the same job.",
        )

    job_repo.update_job(job, {"status": JobStatus.CLOSED.value})
    other_cand = User(
        id=4, email="cand2@example.test", password_hash="h", role=UserRole.CANDIDATE.value
    )
    with pytest.raises(JobClosedError):
        service.submit_application(
            job_id=job.id,
            candidate=other_cand,
            cover_letter="Attempting to apply after the job has been closed.",
        )


def test_listing_and_status_updates_enforce_roles_and_ownership() -> None:
    service, _, owner, other_emp, cand, job = _build_fixture()

    app = service.submit_application(
        job_id=job.id,
        candidate=cand,
        cover_letter="I am very interested in joining your engineering team.",
    )

    with pytest.raises(AuthorizationError):
        service.list_candidate_applications(candidate=owner)

    cand_list = service.list_candidate_applications(candidate=cand)
    assert cand_list.total == 1
    assert cand_list.items[0].job_title == "Backend Engineer"

    with pytest.raises(AuthorizationError):
        service.list_job_applications(job_id=job.id, employer=cand)
    with pytest.raises(AuthorizationError):
        service.list_job_applications(job_id=job.id, employer=other_emp)
    with pytest.raises(ResourceNotFoundError):
        service.list_job_applications(job_id=999, employer=owner)

    emp_list = service.list_job_applications(job_id=job.id, employer=owner)
    assert emp_list.total == 1
    assert emp_list.items[0].candidate_email == "cand@example.test"

    with pytest.raises(AuthorizationError):
        service.update_application_status(
            application_id=app.id,
            employer=cand,
            status=ApplicationStatus.REVIEWED,
        )
    with pytest.raises(AuthorizationError):
        service.update_application_status(
            application_id=app.id,
            employer=other_emp,
            status=ApplicationStatus.REVIEWED,
        )
    with pytest.raises(ResourceNotFoundError):
        service.update_application_status(
            application_id=999,
            employer=owner,
            status=ApplicationStatus.REVIEWED,
        )

    reviewed = service.update_application_status(
        application_id=app.id,
        employer=owner,
        status=ApplicationStatus.REVIEWED,
    )
    assert reviewed.status == ApplicationStatus.REVIEWED.value
