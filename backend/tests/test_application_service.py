"""Unit tests for the application use cases: roles, ownership, states, and transactions."""

import pytest

from app.db.models import User
from app.domain.applications import ApplicationDraft
from app.domain.enums import ApplicationStatus, EmploymentType, JobStatus, UserRole, WorkMode
from app.domain.errors import (
    ApplicationAlreadyExistsError,
    ApplicationNotFoundError,
    JobClosedError,
    JobNotFoundError,
    PermissionDeniedError,
)
from app.domain.jobs import JobDraft
from app.domain.pagination import PageRequest
from app.services.application_service import ApplicationService
from tests.support import (
    InMemoryApplicationStore,
    InMemoryJobStore,
    InMemoryUserStore,
    RecordingTransaction,
)

OWNER = User(id=1, email="owner@example.com", password_hash="h", role=UserRole.EMPLOYER)
OTHER = User(id=2, email="other@example.com", password_hash="h", role=UserRole.EMPLOYER)
CANDIDATE = User(id=3, email="cand@example.com", password_hash="h", role=UserRole.CANDIDATE)
DRAFT = ApplicationDraft(cover_letter="I would love to work with you.", resume_url=None)


class Harness:
    def __init__(self) -> None:
        users = InMemoryUserStore()
        users.users.extend([OWNER, OTHER, CANDIDATE])
        self.jobs = InMemoryJobStore()
        self.applications = InMemoryApplicationStore(self.jobs, users)
        self.transaction = RecordingTransaction()
        self.service = ApplicationService(self.applications, self.jobs, self.transaction)
        self.job = self.jobs.add(
            employer_id=OWNER.id,
            draft=JobDraft(
                title="Backend Engineer",
                company_name="Acme Corp",
                description="Build and maintain the services behind our platform.",
                location="Ferrara",
                work_mode=WorkMode.REMOTE,
                employment_type=EmploymentType.FULL_TIME,
            ),
        )


@pytest.fixture
def harness() -> Harness:
    return Harness()


def test_submit_stores_a_submitted_application_and_commits(harness: Harness) -> None:
    application = harness.service.submit(CANDIDATE, harness.job.id, DRAFT)

    assert (application.job_id, application.candidate_id) == (harness.job.id, CANDIDATE.id)
    assert application.status is ApplicationStatus.SUBMITTED
    assert harness.transaction.commits == 1


@pytest.mark.parametrize("actor", [OWNER, OTHER], ids=["owner", "other-employer"])
def test_employers_cannot_submit(harness: Harness, actor: User) -> None:
    with pytest.raises(PermissionDeniedError):
        harness.service.submit(actor, harness.job.id, DRAFT)
    assert harness.applications.applications == []


def test_submit_to_unknown_job(harness: Harness) -> None:
    with pytest.raises(JobNotFoundError):
        harness.service.submit(CANDIDATE, 99, DRAFT)


def test_submit_to_closed_job(harness: Harness) -> None:
    harness.job.status = JobStatus.CLOSED

    with pytest.raises(JobClosedError):
        harness.service.submit(CANDIDATE, harness.job.id, DRAFT)
    assert harness.transaction.commits == 0


def test_second_submission_is_a_duplicate(harness: Harness) -> None:
    harness.service.submit(CANDIDATE, harness.job.id, DRAFT)

    with pytest.raises(ApplicationAlreadyExistsError):
        harness.service.submit(CANDIDATE, harness.job.id, DRAFT)
    assert len(harness.applications.applications) == 1
    assert harness.transaction.commits == 1


def test_duplicate_detected_by_the_store_when_the_check_races(harness: Harness) -> None:
    """If a concurrent request inserts between the check and the insert, ``add`` refuses."""
    harness.service.submit(CANDIDATE, harness.job.id, DRAFT)
    harness.applications.exists = lambda **_: False  # type: ignore[method-assign]

    with pytest.raises(ApplicationAlreadyExistsError):
        harness.service.submit(CANDIDATE, harness.job.id, DRAFT)
    assert harness.transaction.commits == 1


def test_candidate_list_requires_the_candidate_role(harness: Harness) -> None:
    with pytest.raises(PermissionDeniedError):
        harness.service.list_candidate_applications(OWNER, PageRequest())


@pytest.mark.parametrize(
    ("actor", "error"),
    [(OTHER, PermissionDeniedError), (CANDIDATE, PermissionDeniedError)],
    ids=["other-employer", "candidate"],
)
def test_applicants_only_for_the_owner(
    harness: Harness, actor: User, error: type[Exception]
) -> None:
    with pytest.raises(error):
        harness.service.list_job_applicants(actor, harness.job.id, PageRequest())


def test_applicants_of_unknown_job(harness: Harness) -> None:
    with pytest.raises(JobNotFoundError):
        harness.service.list_job_applicants(OWNER, 99, PageRequest())


def test_owner_updates_the_status_and_commits(harness: Harness) -> None:
    application = harness.service.submit(CANDIDATE, harness.job.id, DRAFT)

    updated = harness.service.update_status(OWNER, application.id, ApplicationStatus.REVIEWED)

    assert updated.status is ApplicationStatus.REVIEWED
    assert harness.transaction.commits == 2


@pytest.mark.parametrize("actor", [OTHER, CANDIDATE], ids=["other-employer", "candidate"])
def test_status_changes_only_by_the_owner(harness: Harness, actor: User) -> None:
    application = harness.service.submit(CANDIDATE, harness.job.id, DRAFT)

    with pytest.raises(PermissionDeniedError):
        harness.service.update_status(actor, application.id, ApplicationStatus.REJECTED)
    assert application.status is ApplicationStatus.SUBMITTED
    assert harness.transaction.commits == 1


def test_status_of_unknown_application(harness: Harness) -> None:
    with pytest.raises(ApplicationNotFoundError):
        harness.service.update_status(OWNER, 42, ApplicationStatus.REVIEWED)
