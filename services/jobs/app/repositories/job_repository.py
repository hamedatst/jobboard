from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import Job, OutboxEvent
from app.events.contracts import EVENT_JOB_CREATED


def _job_event_payload(job: Job) -> dict[str, Any]:
    return {
        "job_id": str(job.id),
        "employer_id": str(job.employer_id),
        "title": job.title,
        "company_name": job.company_name,
        "status": job.status,
    }


class JobRepository:
    """Data-access layer for Job postings and transactional outbox events."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def create_with_outbox(
        self,
        *,
        employer_id: UUID,
        title: str,
        company_name: str,
        description: str,
        location: str,
        work_mode: str,
        employment_type: str,
    ) -> Job:
        now = datetime.now(UTC)
        with self._session_factory() as session:
            job = Job(
                employer_id=employer_id,
                title=title,
                company_name=company_name,
                description=description,
                location=location,
                work_mode=work_mode,
                employment_type=employment_type,
                status="Published",
                created_at=now,
                updated_at=now,
            )
            session.add(job)
            session.flush()

            session.add(
                OutboxEvent(
                    event_type=EVENT_JOB_CREATED,
                    aggregate_id=job.id,
                    payload=_job_event_payload(job),
                    occurred_at=now,
                )
            )
            session.commit()
            session.refresh(job)
            return job

    def get_by_id(self, job_id: UUID) -> Job | None:
        with self._session_factory() as session:
            return session.get(Job, job_id)

    def update_with_outbox(
        self,
        *,
        job_id: UUID,
        updates: dict[str, Any],
        event_type: str,
    ) -> Job | None:
        now = datetime.now(UTC)
        with self._session_factory() as session:
            job = session.get(Job, job_id)
            if job is None:
                return None

            for field_name, value in updates.items():
                setattr(job, field_name, value)
            job.updated_at = now
            session.flush()

            session.add(
                OutboxEvent(
                    event_type=event_type,
                    aggregate_id=job.id,
                    payload=_job_event_payload(job),
                    occurred_at=now,
                )
            )
            session.commit()
            session.refresh(job)
            return job

    def search_published(
        self,
        *,
        q: str | None = None,
        location: str | None = None,
        work_mode: str | None = None,
        employment_type: str | None = None,
        page: int = 1,
        page_size: int = 10,
    ) -> tuple[list[Job], int]:
        conditions = [Job.status == "Published"]

        if q:
            needle = q.strip().lower()
            if needle:
                conditions.append(
                    or_(
                        func.lower(Job.title).contains(needle, autoescape=True),
                        func.lower(Job.company_name).contains(needle, autoescape=True),
                    )
                )

        if location:
            loc_needle = location.strip().lower()
            if loc_needle:
                conditions.append(func.lower(Job.location).contains(loc_needle, autoescape=True))

        if work_mode:
            conditions.append(Job.work_mode == work_mode)

        if employment_type:
            conditions.append(Job.employment_type == employment_type)

        with self._session_factory() as session:
            total = int(
                session.scalar(select(func.count()).select_from(Job).where(*conditions)) or 0
            )
            statement = (
                select(Job)
                .where(*conditions)
                .order_by(Job.created_at.desc(), Job.id.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
            items = list(session.scalars(statement).all())
            return items, total

    def list_by_employer(
        self,
        *,
        employer_id: UUID,
        page: int = 1,
        page_size: int = 10,
    ) -> tuple[list[Job], int]:
        condition = Job.employer_id == employer_id
        with self._session_factory() as session:
            total = int(
                session.scalar(select(func.count()).select_from(Job).where(condition)) or 0
            )
            statement = (
                select(Job)
                .where(condition)
                .order_by(Job.created_at.desc(), Job.id.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
            items = list(session.scalars(statement).all())
            return items, total

    def list_unpublished_outbox(self, limit: int = 50) -> list[OutboxEvent]:
        with self._session_factory() as session:
            statement = (
                select(OutboxEvent)
                .where(OutboxEvent.published_at.is_(None))
                .order_by(OutboxEvent.occurred_at.asc(), OutboxEvent.id.asc())
                .limit(limit)
            )
            return list(session.scalars(statement).all())

    def mark_outbox_published(self, event_id: UUID, published_at: datetime) -> None:
        with self._session_factory() as session:
            record = session.get(OutboxEvent, event_id)
            if record is not None:
                record.published_at = published_at
                record.attempts += 1
                session.commit()

    def increment_outbox_attempts(self, event_id: UUID) -> None:
        with self._session_factory() as session:
            record = session.get(OutboxEvent, event_id)
            if record is not None:
                record.attempts += 1
                session.commit()
