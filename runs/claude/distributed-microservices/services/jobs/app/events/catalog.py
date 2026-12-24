"""Events produced by the Jobs service (see the README event catalogue).

All three job events share one payload: the job's current owner, status, display fields and
``version``, which consumers use to ignore stale or re-delivered events.
"""

from typing import Any

from app.clock import as_utc
from app.db.models import Job
from app.events.envelope import EventEnvelope

JOB_CREATED = "job.created"
JOB_UPDATED = "job.updated"
JOB_CLOSED = "job.closed"


def job_payload(job: Job) -> dict[str, Any]:
    return {
        "job_id": job.id,
        "employer_id": job.employer_id,
        "title": job.title,
        "company_name": job.company_name,
        "status": job.status,
        "version": job.version,
        "updated_at": as_utc(job.updated_at).isoformat(),
    }


def job_event(event_type: str, job: Job, *, producer: str) -> EventEnvelope:
    return EventEnvelope.new(event_type, job_payload(job), producer=producer)
