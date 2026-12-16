"""Unit tests for the job use cases: roles, ownership, and transactions."""

import pytest

from app.db.models import User
from app.domain.enums import EmploymentType, JobStatus, UserRole, WorkMode
from app.domain.errors import JobNotFoundError, PermissionDeniedError
from app.domain.jobs import JobDraft, JobSearchCriteria
from app.domain.pagination import PageRequest
from app.services.job_service import JobService
from tests.support import InMemoryJobStore, RecordingTransaction

DRAFT = JobDraft(
    title="Backend Engineer",
    company_name="Acme Corp",
    description="Build and maintain the services behind our platform.",
    location="Ferrara",
    work_mode=WorkMode.HYBRID,
    employment_type=EmploymentType.FULL_TIME,
)
OWNER = User(id=1, email="owner@example.com", password_hash="h", role=UserRole.EMPLOYER)
OTHER = User(id=2, email="other@example.com", password_hash="h", role=UserRole.EMPLOYER)
CANDIDATE = User(id=3, email="cand@example.com", password_hash="h", role=UserRole.CANDIDATE)


class Harness:
    def __init__(self) -> None:
        self.store = InMemoryJobStore()
        self.transaction = RecordingTransaction()
        self.service = JobService(self.store, self.transaction)


@pytest.fixture
def harness() -> Harness:
    return Harness()


def test_create_job_records_the_owner_and_commits(harness: Harness) -> None:
    job = harness.service.create_job(OWNER, DRAFT)

    assert (job.employer_id, job.status) == (OWNER.id, JobStatus.PUBLISHED)
    assert harness.transaction.commits == 1


def test_candidates_cannot_create_jobs(harness: Harness) -> None:
    with pytest.raises(PermissionDeniedError):
        harness.service.create_job(CANDIDATE, DRAFT)
    assert harness.store.jobs == []
    assert harness.transaction.commits == 0


@pytest.mark.parametrize("actor", [OTHER, CANDIDATE], ids=["other-employer", "candidate"])
def test_only_the_owner_may_update(harness: Harness, actor: User) -> None:
    job = harness.service.create_job(OWNER, DRAFT)

    with pytest.raises(PermissionDeniedError):
        harness.service.update_job(actor, job.id, {"status": JobStatus.CLOSED})
    assert job.status is JobStatus.PUBLISHED
    assert harness.transaction.commits == 1


def test_update_of_unknown_job_is_not_found(harness: Harness) -> None:
    with pytest.raises(JobNotFoundError):
        harness.service.update_job(OWNER, 42, {"title": "New title"})


def test_non_editable_fields_are_refused(harness: Harness) -> None:
    job = harness.service.create_job(OWNER, DRAFT)

    with pytest.raises(ValueError, match="employer_id"):
        harness.service.update_job(OWNER, job.id, {"employer_id": "2"})


def test_closing_hides_the_job_except_from_its_owner(harness: Harness) -> None:
    job = harness.service.create_job(OWNER, DRAFT)
    harness.service.update_job(OWNER, job.id, {"status": JobStatus.CLOSED})

    assert harness.service.search_jobs(JobSearchCriteria(), PageRequest()).total == 0
    assert harness.service.get_job(job.id, OWNER) is job
    for viewer in (None, OTHER, CANDIDATE):
        with pytest.raises(JobNotFoundError):
            harness.service.get_job(job.id, viewer)
    assert harness.service.list_employer_jobs(OWNER, PageRequest()).items == [job]


def test_published_jobs_are_visible_to_everyone(harness: Harness) -> None:
    job = harness.service.create_job(OWNER, DRAFT)

    for viewer in (None, OTHER, CANDIDATE, OWNER):
        assert harness.service.get_job(job.id, viewer) is job


def test_unknown_job_details_are_not_found(harness: Harness) -> None:
    with pytest.raises(JobNotFoundError):
        harness.service.get_job(42, OWNER)


def test_candidates_have_no_employer_listing(harness: Harness) -> None:
    with pytest.raises(PermissionDeniedError):
        harness.service.list_employer_jobs(CANDIDATE, PageRequest())
