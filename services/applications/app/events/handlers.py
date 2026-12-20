"""Event handlers: translate event payloads into read-model use cases."""

from pydantic import BaseModel, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain import JobSnapshotData, UserSnapshotData
from app.events.contracts import (
    JOB_CLOSED,
    JOB_CREATED,
    JOB_UPDATED,
    USER_REGISTERED,
    InvalidEventPayloadError,
    JobChangedPayload,
    UserRegisteredPayload,
)
from app.events.envelope import EventEnvelope
from app.events.processor import EventHandler
from app.services.read_models import ReadModelService


def parse_payload[PayloadT: BaseModel](model: type[PayloadT], envelope: EventEnvelope) -> PayloadT:
    try:
        return model.model_validate(envelope.data)
    except ValidationError as exc:
        raise InvalidEventPayloadError(f"Invalid payload for {envelope.event_type}") from exc


async def handle_user_registered(session: AsyncSession, envelope: EventEnvelope) -> None:
    payload = parse_payload(UserRegisteredPayload, envelope)
    await ReadModelService(session).record_user(
        UserSnapshotData(user_id=payload.user_id, email=payload.email, role=payload.role)
    )


async def handle_job_changed(session: AsyncSession, envelope: EventEnvelope) -> None:
    payload = parse_payload(JobChangedPayload, envelope)
    await ReadModelService(session).apply_job_change(
        JobSnapshotData(
            job_id=payload.job_id,
            employer_id=payload.employer_id,
            title=payload.title,
            company_name=payload.company_name,
            status=payload.status,
            version=payload.version,
            source_updated_at=payload.updated_at,
        )
    )


def build_handlers() -> dict[str, EventHandler]:
    return {
        USER_REGISTERED: handle_user_registered,
        JOB_CREATED: handle_job_changed,
        JOB_UPDATED: handle_job_changed,
        JOB_CLOSED: handle_job_changed,
    }
