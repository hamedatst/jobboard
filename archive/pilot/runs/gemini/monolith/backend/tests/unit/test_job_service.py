"""Unit tests for JobService business logic, ownership, and role enforcement."""

from typing import Any

import pytest

from app.db.models import (
    EmploymentType,
    Job,
    JobStatus,
    User,
    UserRole,
    WorkMode,
    utc_now,
)
from app.services.exceptions import AuthorizationError, ResourceNotFoundError
from app.services.job_service import JobService


class _InMemoryJobRepository:
    def __init__(self) -> None:
        self._jobs: dict[int, Job] = {}
        self._next_id = 1

    def get_by_id(self, job_id: int) -> Job | None:
        return self._jobs.get(job_id)

    def create_job(
        self,
        employer_id: int,
        title: str,
        company_name: str,
        description: str,
        location: str,
        work_mode: WorkMode,
        employment_type: EmploymentType,
    ) -> Job:
        now = utc_now()
        job = Job(
            id=self._next_id,
            employer_id=employer_id,
            title=title,
            company_name=company_name,
            description=description,
            location=location,
            work_mode=work_mode.value,
            employment_type=employment_type.value,
            status=JobStatus.PUBLISHED.value,
            created_at=now,
            updated_at=now,
        )
        self._jobs[self._next_id] = job
        self._next_id += 1
        return job

    def update_job(self, job: Job, updates: dict[str, Any]) -> Job:
        for key, value in updates.items():
            setattr(job, key, value)
        job.updated_at = utc_now()
        return job

    def search_published_jobs(
        self,
        *,
        query: str | None,
        location: str | None,
        work_mode: WorkMode | None,
        employment_type: EmploymentType | None,
        page: int,
        page_size: int,
    ) -> tuple[list[Job], int]:
        items = [
            job
            for job in self._jobs.values()
            if job.status == JobStatus.PUBLISHED.value
            and (
                query is None
                or query.lower() in job.title.lower()
                or query.lower() in job.company_name.lower()
            )
            and (location is None or location.lower() in job.location.lower())
            and (work_mode is None or job.work_mode == work_mode.value)
            and (employment_type is None or job.employment_type == employment_type.value)
        ]
        items.sort(key=lambda j: (j.created_at, j.id), reverse=True)
        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def list_by_employer(
        self,
        *,
        employer_id: int,
        page: int,
        page_size: int,
    ) -> tuple[list[Job], int]:
        items = [job for job in self._jobs.values() if job.employer_id == employer_id]
        items.sort(key=lambda j: (j.created_at, j.id), reverse=True)
        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total


def _make_user(user_id: int, role: UserRole) -> User:
    return User(
        id=user_id,
        email=f"user{user_id}@example.test",
        password_hash="hashed",
        role=role.value,
    )


def test_create_job_enforces_employer_role_and_defaults_published() -> None:
    service = JobService(repository=_InMemoryJobRepository())
    employer = _make_user(1, UserRole.EMPLOYER)
    candidate = _make_user(2, UserRole.CANDIDATE)

    with pytest.raises(AuthorizationError):
        service.create_job(
            employer=candidate,
            title="Software Engineer",
            company_name="Acme",
            description="Build reliable full-stack applications in Python and React.",
            location="Berlin",
            work_mode=WorkMode.REMOTE,
            employment_type=EmploymentType.FULL_TIME,
        )

    created = service.create_job(
        employer=employer,
        title="Software Engineer",
        company_name="Acme",
        description="Build reliable full-stack applications in Python and React.",
        location="Berlin",
        work_mode=WorkMode.REMOTE,
        employment_type=EmploymentType.FULL_TIME,
    )
    assert created.employer_id == 1
    assert created.status == JobStatus.PUBLISHED.value


def test_update_job_enforces_ownership_and_missing_resource() -> None:
    service = JobService(repository=_InMemoryJobRepository())
    owner = _make_user(1, UserRole.EMPLOYER)
    other_employer = _make_user(2, UserRole.EMPLOYER)
    candidate = _make_user(3, UserRole.CANDIDATE)

    job = service.create_job(
        employer=owner,
        title="Backend Developer",
        company_name="Acme",
        description="Maintain APIs and PostgreSQL data pipelines with FastAPI.",
        location="Munich",
        work_mode=WorkMode.HYBRID,
        employment_type=EmploymentType.FULL_TIME,
    )

    with pytest.raises(ResourceNotFoundError):
        service.get_job_details(999)

    with pytest.raises(ResourceNotFoundError):
        service.update_job(job_id=999, employer=owner, title="Updated Title")

    with pytest.raises(AuthorizationError):
        service.update_job(job_id=job.id, employer=other_employer, title="Hijacked")

    with pytest.raises(AuthorizationError):
        service.update_job(job_id=job.id, employer=candidate, title="Hijacked")

    unchanged = service.update_job(job_id=job.id, employer=owner)
    assert unchanged.title == "Backend Developer"

    closed = service.update_job(job_id=job.id, employer=owner, status=JobStatus.CLOSED)
    assert closed.status == JobStatus.CLOSED.value

    # Closed jobs return ResourceNotFoundError for guests, candidates, and other employers
    with pytest.raises(ResourceNotFoundError):
        service.get_job_details(job.id)
    with pytest.raises(ResourceNotFoundError):
        service.get_job_details(job.id, viewer=candidate)
    with pytest.raises(ResourceNotFoundError):
        service.get_job_details(job.id, viewer=other_employer)

    # Owning employer can still view their own closed job details
    assert service.get_job_details(job.id, viewer=owner).id == job.id


def test_search_and_employer_listings_trim_whitespace_and_enforce_role() -> None:
    service = JobService(repository=_InMemoryJobRepository())
    employer = _make_user(1, UserRole.EMPLOYER)
    candidate = _make_user(2, UserRole.CANDIDATE)

    service.create_job(
        employer=employer,
        title="Frontend Engineer",
        company_name="Nova Labs",
        description="Design accessible TypeScript and React interfaces for users.",
        location="Remote",
        work_mode=WorkMode.REMOTE,
        employment_type=EmploymentType.FULL_TIME,
    )

    search_result = service.search_public_jobs(query="   nova  ", location="   ")
    assert search_result.total == 1

    with pytest.raises(AuthorizationError):
        service.list_employer_jobs(employer=candidate)

    employer_result = service.list_employer_jobs(employer=employer)
    assert employer_result.total == 1
