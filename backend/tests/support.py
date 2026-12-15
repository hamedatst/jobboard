"""Test doubles and constants shared across backend tests."""

from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher as Argon2PasswordHasher

from app.core.passwords import PasswordHasher
from app.db.models import Job, User
from app.domain.enums import JobStatus, UserRole
from app.domain.errors import EmailAlreadyRegisteredError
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
