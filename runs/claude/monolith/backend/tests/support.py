"""Test doubles and constants shared across backend tests."""

import re
from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher as Argon2PasswordHasher
from fastapi import FastAPI

from app.core.passwords import PasswordHasher
from app.db.models import Application, Job, User
from app.domain.applications import ApplicationDraft, CandidateApplication, JobApplicant
from app.domain.enums import ApplicationStatus, JobStatus, UserRole
from app.domain.errors import ApplicationAlreadyExistsError, EmailAlreadyRegisteredError
from app.domain.jobs import JobDraft, JobSearchCriteria
from app.domain.pagination import Page, PageRequest

# Nothing listens on the discard port, so connections fail quickly without a real database.
UNREACHABLE_DATABASE_URL = "postgresql://jobboard:not-a-real-secret@127.0.0.1:9/jobboard"

DEFAULT_PASSWORD = "correct horse battery"

# Signatures of the ``register_user`` and ``log_in`` fixtures.
RegisterUser = Callable[..., dict[str, object]]
LogIn = Callable[..., str]

# 64 characters, so tests may also sign HS512 tokens without key-length warnings.
TEST_JWT_SECRET = "test-only-signing-key-" + "0123456789abcdef" * 2 + "0123456789"


def api_endpoints(app: FastAPI) -> set[tuple[str, str]]:
    """(method, path) of every documented endpoint, with path parameters written ``{id}``."""
    return {
        (method.upper(), re.sub(r"\{[^}]+\}", "{id}", path))
        for path, operations in app.openapi()["paths"].items()
        for method in operations
    }


def fast_password_hasher() -> PasswordHasher:
    """Argon2id with minimal cost so tests run quickly. Never use outside tests."""
    return PasswordHasher(Argon2PasswordHasher(time_cost=1, memory_cost=8, parallelism=1))


class FakeDatabaseAvailability:
    """Stand-in for the health repository with a switchable result."""

    def __init__(self, available: bool) -> None:
        self.available = available

    def is_database_available(self) -> bool:
        return self.available


class InMemoryUserStore:
    """Stand-in for ``UserRepository`` that mirrors its case-insensitive email rules."""

    def __init__(self) -> None:
        self.users: list[User] = []

    def get_by_id(self, user_id: int) -> User | None:
        return next((user for user in self.users if user.id == user_id), None)

    def get_by_email(self, email: str) -> User | None:
        return self._find_by_email(email)

    def add(self, *, email: str, password_hash: str, role: UserRole) -> User:
        # Like the database's unique index, independent of any earlier lookup.
        if self._find_by_email(email) is not None:
            raise EmailAlreadyRegisteredError
        user = User(
            id=len(self.users) + 1,
            email=email,
            password_hash=password_hash,
            role=role,
            created_at=datetime.now(UTC),
        )
        self.users.append(user)
        return user

    def remove(self, user_id: int) -> None:
        """Simulate an account that disappeared after a token was issued."""
        self.users = [user for user in self.users if user.id != user_id]

    def _find_by_email(self, email: str) -> User | None:
        wanted = email.lower()
        return next((user for user in self.users if user.email.lower() == wanted), None)


class RecordingTransaction:
    def __init__(self) -> None:
        self.commits = 0

    def commit(self) -> None:
        self.commits += 1


class InMemoryJobStore:
    """Stand-in for ``JobRepository`` with the same filtering, ordering, and paging rules."""

    def __init__(self) -> None:
        self.jobs: list[Job] = []
        self._clock = datetime(2026, 1, 1, tzinfo=UTC)

    def _tick(self) -> datetime:
        self._clock += timedelta(minutes=1)
        return self._clock

    def add(self, *, employer_id: int, draft: JobDraft) -> Job:
        now = self._tick()
        job = Job(
            id=len(self.jobs) + 1,
            employer_id=employer_id,
            status=JobStatus.PUBLISHED,
            created_at=now,
            updated_at=now,
            **asdict(draft),
        )
        self.jobs.append(job)
        return job

    def get_by_id(self, job_id: int) -> Job | None:
        return next((job for job in self.jobs if job.id == job_id), None)

    def save(self, job: Job) -> Job:
        job.updated_at = self._tick()
        return job

    def search_published(self, criteria: JobSearchCriteria, request: PageRequest) -> Page[Job]:
        def matches(job: Job) -> bool:
            text = (criteria.text or "").lower()
            return (
                job.status is JobStatus.PUBLISHED
                and (text in job.title.lower() or text in job.company_name.lower())
                and (criteria.location or "").lower() in job.location.lower()
                and criteria.work_mode in (None, job.work_mode)
                and criteria.employment_type in (None, job.employment_type)
            )

        return self._page([job for job in self.jobs if matches(job)], request)

    def list_by_employer(self, employer_id: int, request: PageRequest) -> Page[Job]:
        return self._page([job for job in self.jobs if job.employer_id == employer_id], request)

    @staticmethod
    def _page(jobs: list[Job], request: PageRequest) -> Page[Job]:
        ordered = sorted(jobs, key=lambda job: (job.created_at, job.id), reverse=True)
        items = ordered[request.offset : request.offset + request.page_size]
        return Page(items=items, total=len(ordered), request=request)


class InMemoryApplicationStore:
    """Stand-in for ``ApplicationRepository``, joined with in-memory jobs and accounts."""

    def __init__(self, jobs: InMemoryJobStore, users: InMemoryUserStore) -> None:
        self.applications: list[Application] = []
        self._jobs = jobs
        self._users = users
        self._clock = datetime(2026, 6, 1, tzinfo=UTC)

    def _tick(self) -> datetime:
        self._clock += timedelta(minutes=1)
        return self._clock

    def add(self, *, job_id: int, candidate_id: int, draft: ApplicationDraft) -> Application:
        # Like the unique constraint: independent of ``exists``, which tests may stub out.
        if self._has(job_id, candidate_id):
            raise ApplicationAlreadyExistsError
        now = self._tick()
        application = Application(
            id=len(self.applications) + 1,
            job_id=job_id,
            candidate_id=candidate_id,
            status=ApplicationStatus.SUBMITTED,
            created_at=now,
            updated_at=now,
            **asdict(draft),
        )
        self.applications.append(application)
        return application

    def exists(self, *, job_id: int, candidate_id: int) -> bool:
        return self._has(job_id, candidate_id)

    def _has(self, job_id: int, candidate_id: int) -> bool:
        return any(
            item.job_id == job_id and item.candidate_id == candidate_id
            for item in self.applications
        )

    def get_by_id(self, application_id: int) -> Application | None:
        return next((item for item in self.applications if item.id == application_id), None)

    def save(self, application: Application) -> Application:
        application.updated_at = self._tick()
        return application

    def list_for_candidate(
        self, candidate_id: int, request: PageRequest
    ) -> Page[CandidateApplication]:
        items = []
        for application in self._newest_first(candidate_id=candidate_id):
            job = self._jobs.get_by_id(application.job_id)
            assert job is not None
            items.append(CandidateApplication(application, job.title, job.company_name, job.status))
        return self._page(items, request)

    def list_for_job(self, job_id: int, request: PageRequest) -> Page[JobApplicant]:
        items = []
        for application in self._newest_first(job_id=job_id):
            user = self._users.get_by_id(application.candidate_id)
            assert user is not None
            items.append(JobApplicant(application, user.email))
        return self._page(items, request)

    def _newest_first(self, **criteria: int) -> list[Application]:
        matching = [
            item
            for item in self.applications
            if all(getattr(item, field) == value for field, value in criteria.items())
        ]
        return sorted(matching, key=lambda item: (item.created_at, item.id), reverse=True)

    @staticmethod
    def _page[T](items: list[T], request: PageRequest) -> Page[T]:
        page_items = items[request.offset : request.offset + request.page_size]
        return Page(items=page_items, total=len(items), request=request)
