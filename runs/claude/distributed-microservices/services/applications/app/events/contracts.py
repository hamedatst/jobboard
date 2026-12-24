"""Payload contracts of the events consumed by the Applications service.

These mirror the event catalogue documented in the README. Unknown payload fields are
ignored so producers can add fields without breaking this consumer.
"""

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.domain import JobStatus, Role

USER_REGISTERED = "user.registered"
JOB_CREATED = "job.created"
JOB_UPDATED = "job.updated"
JOB_CLOSED = "job.closed"

CONSUMED_EVENT_TYPES: tuple[str, ...] = (USER_REGISTERED, JOB_CREATED, JOB_UPDATED, JOB_CLOSED)


class InvalidEventPayloadError(Exception):
    """The event is well-formed but its payload violates the contract (never retryable)."""


class UserRegisteredPayload(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    user_id: int = Field(ge=1)
    email: str = Field(min_length=3, max_length=320)
    role: Role


class JobChangedPayload(BaseModel):
    """Payload of ``job.created``, ``job.updated`` and ``job.closed``."""

    model_config = ConfigDict(frozen=True, extra="ignore")

    job_id: int = Field(ge=1)
    employer_id: int = Field(ge=1)
    title: str = Field(min_length=1, max_length=120)
    company_name: str = Field(min_length=1, max_length=100)
    status: JobStatus
    version: int = Field(ge=1)
    updated_at: AwareDatetime
