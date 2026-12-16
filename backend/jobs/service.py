from uuid import UUID, uuid4

from fastapi import HTTPException

from shared.access import Principal, Role
from shared.job_events import EventName, JobEvent

from . import repository
from .models import CreateJob, PatchJob, StoredJob


def record_event(db, name: EventName, job: StoredJob):
    repository.enqueue(
        db, JobEvent(event_id=uuid4(), name=name, revision=job.revision, job=job)
    )


def publish(owner: UUID, details: CreateJob) -> StoredJob:
    with repository.connect() as db:
        job = repository.insert(db, owner, details)
        record_event(db, "job.created", job)
        return job


def edit(owner: UUID, job_id: UUID, patch: PatchJob) -> StoredJob:
    with repository.connect() as db:
        current = repository.find(db, job_id, lock=True)
        if current is None:
            raise HTTPException(404, "Job not found")
        if current.employer_id != owner:
            raise HTTPException(403, "This job belongs to another employer")
        changes = patch.model_dump(exclude_unset=True)
        if all(getattr(current, key) == value for key, value in changes.items()):
            return current
        job = repository.update(db, job_id, changes)
        closed = current.status != "Closed" and job.status == "Closed"
        record_event(db, "job.closed" if closed else "job.updated", job)
        return job


def detail(job_id: UUID, viewer: Principal | None) -> StoredJob:
    with repository.connect() as db:
        job = repository.find(db, job_id)
    if job is None or (
        job.status == "Closed"
        and not (
            viewer and viewer.role == Role.EMPLOYER and viewer.id == job.employer_id
        )
    ):
        raise HTTPException(404, "Job not found")
    return job
